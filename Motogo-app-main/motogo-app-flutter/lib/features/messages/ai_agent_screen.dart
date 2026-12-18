import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/foundation.dart' show TargetPlatform, defaultTargetPlatform;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../../core/theme.dart';
import '../../core/router.dart';
import '../../core/i18n/i18n_provider.dart';
import '../../core/i18n/app_lang.dart';
import '../../core/supabase_client.dart';
import '../../core/friendly_error.dart';
import '../../core/widgets/error_feedback.dart';
import '../auth/widgets/toast_helper.dart';
import '../sos/sos_provider.dart' show hasActiveRentalProvider;
import '../../core/widgets/mg_nav_controls.dart';
import '../../core/v2/flag/v2_scope.dart';
import 'v2/ai_chat_parts_v2.dart';
import 'v2/ai_chat_view_v2.dart';
import 'v2/ai_photo_sheet_v2.dart';

/// AI Moto Agent chat — mirrors s-ai-agent from ai-agent-ui.js + ai-agent-send.js.
/// Calls ai-moto-agent edge function with booking context.
class AiAgentScreen extends StatefulWidget {
  const AiAgentScreen({super.key});

  @override
  State<AiAgentScreen> createState() => _AiAgentState();
}

class _AiAgentState extends State<AiAgentScreen> {
  final _inputCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  final _messages = <_ChatMsg>[];
  bool _sending = false;
  String? _bookingId;
  // Fotky budíků/kontrolek přiložené k příští zprávě (JPEG bytes, max 3) —
  // AI je porovná s návodem motorky (backend ai-moto-agent už images umí).
  final _pendingImages = <Uint8List>[];

  bool _greeted = false;
  bool _slow = false;
  Timer? _slowTimer;

  @override
  void initState() {
    super.initState();
    _fetchActiveBooking();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Greeting added here (not initState) so Localizations is available.
    if (!_greeted) {
      _greeted = true;
      _messages.add(_ChatMsg(text: t(context).tr('aiGreeting'), isBot: true));
    }
  }

  Future<void> _fetchActiveBooking() async {
    try {
      final user = MotoGoSupabase.currentUser;
      if (user == null) return;
      // Servisní chat se má vztahovat k motorce, na které zákazník PRÁVĚ jede.
      // Dřívější `limit(1)` řazený dle start_date vracel budoucí rezervaci místo
      // běžícího pronájmu (novější start_date vyhrál) → agent radil k jiné motorce.
      final rows = await MotoGoSupabase.client.from('bookings')
          .select('id, status')
          .eq('user_id', user.id)
          .inFilter('status', ['active', 'reserved'])
          .eq('payment_status', 'paid')
          .order('start_date', ascending: false)
          .limit(10) as List;
      if (rows.isEmpty) return;
      final active = rows.cast<Map<String, dynamic>>()
          .where((r) => r['status'] == 'active').toList();
      _bookingId = (active.isNotEmpty ? active.first : rows.first)['id'] as String;
    } catch (_) {}
  }

  Future<void> _send() async {
    var text = _inputCtrl.text.trim();
    final images = List<Uint8List>.from(_pendingImages);
    if ((text.isEmpty && images.isEmpty) || _sending) return;
    // Samotná fotka bez textu: backend vyžaduje neprázdnou zprávu.
    if (text.isEmpty) text = t(context).tr('aiPhotoOnlyMsg');

    final msg = _ChatMsg(text: text, isBot: false, images: images);
    setState(() {
      _messages.add(msg);
      _pendingImages.clear();
    });
    _inputCtrl.clear();
    await _dispatch(msg);
  }

  /// Zkusit znovu — stejná zpráva i fotky (dřív se text i fotky ztratily).
  Future<void> _retry(_ChatMsg msg) async {
    if (_sending) return;
    setState(() {
      msg.failed = false;
      _messages.removeWhere((m) => m.errorFor == msg);
    });
    await _dispatch(msg);
  }

  Future<void> _dispatch(_ChatMsg msg) async {
    final lang = normalizeAppLang(Localizations.localeOf(context).languageCode);
    setState(() {
      _sending = true;
      _slow = false;
    });
    _scrollToBottom();
    // Po 20 s „Ještě přemýšlím…" — odpověď může trvat (limit 90 s).
    _slowTimer?.cancel();
    _slowTimer = Timer(const Duration(seconds: 20), () {
      if (mounted && _sending) setState(() => _slow = true);
    });

    // Build conversation history (without greeting / SOS hint chips / chyby)
    // so the agent has context of the whole chat — without this every
    // message was answered in isolation. Odesílaná zpráva jde zvlášť.
    final history = <Map<String, String>>[];
    for (final m in _messages) {
      if (m.isSosHint || m.errorFor != null || m.failed || identical(m, msg)) continue;
      if (m.isBot && m == _messages.first) continue; // skip greeting
      history.add({'role': m.isBot ? 'assistant' : 'user', 'content': m.text});
    }

    try {
      final version = await aiAgentAppVersion();
      final res = await MotoGoSupabase.client.functions.invoke(
        'ai-moto-agent',
        body: {
          'message': msg.text,
          'booking_id': _bookingId,
          'lang': lang,
          'conversation_history': history,
          'supports_images': true,
          // Kanál pro agenta (2026-12-17): platforma, verze appky a že tahle
          // verze umí půjčení samotné výbavy — server neznámá pole toleruje.
          'platform': aiAgentPlatform(),
          'app_version': version,
          'supports_gear': true,
          if (msg.images.isNotEmpty)
            'images': [
              for (final img in msg.images)
                {'base64': base64Encode(img), 'media_type': 'image/jpeg'},
            ],
        },
      );

      final data = res.data as Map<String, dynamic>?;
      final replyData = data?['reply'] as String?;
      final suggestSos = data?['suggest_sos'] as bool? ?? false;

      if (mounted) {
        final canSos = ProviderScope.containerOf(context, listen: false)
            .read(hasActiveRentalProvider);
        final reply = replyData ?? t(context).tr('aiProcessError');
        setState(() {
          _messages.add(_ChatMsg(text: reply, isBot: true));
          if (suggestSos && canSos) {
            _messages.add(_ChatMsg(
              text: t(context).tr('aiSuggestSos'),
              isBot: true,
              isSosHint: true,
            ));
          }
        });
      }
    } catch (e) {
      FriendlyError.log('ai_agent_failed', e);
      if (mounted) {
        final tr = t(context);
        final fe = FriendlyError.of(e);
        final text = switch (fe.kind) {
          FriendlyKind.offline => tr.tr('eoAiOffline'),
          FriendlyKind.tooLarge => tr.tr('eoAiTooLarge'),
          FriendlyKind.rateLimit => tr.tr('eoRateBody'),
          FriendlyKind.auth => '${tr.tr('eoAuthBody')} ${tr.tr('eoAuthHint')}',
          _ => tr.tr('eoAiDown'),
        };
        final canSos = ProviderScope.containerOf(context, listen: false)
            .read(hasActiveRentalProvider);
        setState(() {
          msg.failed = true;
          _messages.add(_ChatMsg(text: '❌ $text', isBot: true, errorFor: msg));
          if (canSos) {
            _messages.add(_ChatMsg(
                text: tr.tr('aiSuggestSos'), isBot: true, isSosHint: true, errorFor: msg));
          }
        });
      }
    }

    _slowTimer?.cancel();
    if (mounted) {
      setState(() => _sending = false);
      _scrollToBottom();
    }
  }

  Future<void> _attachPhoto() async {
    if (_pendingImages.length >= 3) {
      showMotoGoToast(context, icon: '📷', title: t(context).tr('aiPhotoLimit'));
      return;
    }
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (ctx) => MgV2.on(ctx)
          // v2 vzhled výběru zdroje (kill-switch) — stejné návratové hodnoty.
          ? AiPhotoSheetV2(
              onCamera: () => Navigator.pop(ctx, ImageSource.camera),
              onGallery: () => Navigator.pop(ctx, ImageSource.gallery),
            )
          : SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const MgSheetHandle(margin: EdgeInsets.fromLTRB(12, 4, 12, 0)),
          ListTile(
            leading: const Icon(Icons.photo_camera_outlined),
            title: Text(t(ctx).tr('aiTakePhoto')),
            onTap: () => Navigator.pop(ctx, ImageSource.camera),
          ),
          ListTile(
            leading: const Icon(Icons.photo_library_outlined),
            title: Text(t(ctx).tr('aiPickGallery')),
            onTap: () => Navigator.pop(ctx, ImageSource.gallery),
          ),
        ]),
      ),
    );
    if (source == null) return;
    try {
      // Komprese jako v SOS reportu; 1280 px bohatě stačí na čitelnost kontrolek
      // a 3 fotky se vejdou do request limitu edge funkce.
      final picked = await ImagePicker().pickImage(
        source: source, imageQuality: 75, maxWidth: 1280,
      );
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      if (!mounted) return;
      setState(() => _pendingImages.add(bytes));
    } catch (e) {
      // Proč (oprávnění / chyba) a jak dál — dřív jen „Fotku se nepodařilo načíst".
      if (mounted) {
        showErrorSnack(context, t(context).tr('aiPhotoError'), e,
            where: 'ai_photo_pick',
            perm: source == ImageSource.camera ? DevicePerm.camera : DevicePerm.photos);
      }
    }
  }

  void _scrollToBottom() {
    Future.delayed(const Duration(milliseconds: 100), () {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(_scrollCtrl.position.maxScrollExtent,
            duration: const Duration(milliseconds: 200), curve: Curves.easeOut);
      }
    });
  }

  @override
  void dispose() {
    _slowTimer?.cancel();
    _inputCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // v2 vzhled (kill-switch app_v2_ui, PLAN §2.5.2): stejný stav i akce.
    if (MgV2.on(context)) {
      return AiChatViewV2(
        items: [
          for (final m in _messages)
            AiChatItemV2(
              text: m.text,
              isBot: m.isBot,
              isSosHint: m.isSosHint,
              isError: m.errorFor != null && !m.isSosHint,
              failed: m.failed,
              images: m.images,
              onRetry: () => _retry(m),
            ),
        ],
        sending: _sending,
        slow: _slow,
        pendingImages: _pendingImages,
        onRemoveImage: (i) => setState(() => _pendingImages.removeAt(i)),
        inputCtrl: _inputCtrl,
        scrollCtrl: _scrollCtrl,
        onBack: () => context.backOr(Routes.home),
        onSend: _send,
        onAttach: _attachPhoto,
        onSos: () => context.push(Routes.sos),
      );
    }
    return Scaffold(
      backgroundColor: MotoGoColors.bg,
      appBar: AppBar(
        leading: MgBackTap(
          onTap: () => context.backOr(Routes.home),
          child: Center(
            child: Container(
              width: 36, height: 36,
              decoration: BoxDecoration(color: MotoGoColors.green, borderRadius: BorderRadius.circular(10)),
              child: const Center(child: Text('←', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Colors.black))),
            ),
          ),
        ),
        title: Text('🤖 ${t(context).tr('aiServiceAgent')}'),
        backgroundColor: MotoGoColors.dark,
      ),
      body: Column(
        children: [
          // Chat messages
          Expanded(
            child: ListView.builder(
              controller: _scrollCtrl,
              padding: const EdgeInsets.all(16),
              itemCount: _messages.length + (_sending ? 1 : 0),
              itemBuilder: (_, i) {
                if (i == _messages.length) {
                  // Typing indicator
                  return Align(
                    alignment: Alignment.centerLeft,
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Text(t(context).tr(_slow ? 'eoAiStillThinking' : 'aiThinking'), style: const TextStyle(fontSize: 12, color: MotoGoColors.g400)),
                    ),
                  );
                }
                final msg = _messages[i];
                return _buildBubble(msg);
              },
            ),
          ),

          // Náhledy přiložených fotek
          if (_pendingImages.isNotEmpty)
            Container(
              color: Colors.white,
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              child: Row(children: [
                for (var i = 0; i < _pendingImages.length; i++)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: Stack(children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(8),
                        child: Image.memory(_pendingImages[i],
                            width: 56, height: 56, fit: BoxFit.cover),
                      ),
                      Positioned(
                        top: 0, right: 0,
                        child: GestureDetector(
                          onTap: () => setState(() => _pendingImages.removeAt(i)),
                          child: Container(
                            decoration: const BoxDecoration(
                                color: Colors.black54, shape: BoxShape.circle),
                            child: const Icon(Icons.close, size: 16, color: Colors.white),
                          ),
                        ),
                      ),
                    ]),
                  ),
              ]),
            ),

          // Input bar
          Container(
            padding: EdgeInsets.fromLTRB(16, 8, 16, MediaQuery.of(context).padding.bottom + 10),
            decoration: BoxDecoration(
              color: Colors.white,
              border: Border(top: BorderSide(color: MotoGoColors.g200)),
            ),
            child: Row(children: [
              GestureDetector(
                onTap: _attachPhoto,
                child: Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: Icon(Icons.photo_camera_outlined,
                      size: 26,
                      color: _pendingImages.isEmpty ? MotoGoColors.g400 : MotoGoColors.green),
                ),
              ),
              Expanded(
                child: TextField(
                  controller: _inputCtrl,
                  decoration: InputDecoration(
                    hintText: t(context).tr('aiDescribeProblemHint'),
                    hintStyle: const TextStyle(fontSize: 13),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(50), borderSide: const BorderSide(color: MotoGoColors.g200)),
                  ),
                  onSubmitted: (_) => _send(),
                  maxLines: null,
                ),
              ),
              const SizedBox(width: 8),
              GestureDetector(
                onTap: _send,
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: const BoxDecoration(color: MotoGoColors.green, shape: BoxShape.circle),
                  child: const Icon(Icons.send, size: 20, color: Colors.black),
                ),
              ),
            ]),
          ),
        ],
      ),
    );
  }

  Widget _buildBubble(_ChatMsg msg) {
    if (msg.isSosHint) {
      return Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: GestureDetector(
          onTap: () => context.push(Routes.sos),
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: MotoGoColors.redBg,
              borderRadius: BorderRadius.circular(MotoGoTheme.radiusSm),
              border: Border.all(color: const Color(0xFFFCA5A5)),
            ),
            child: Row(children: [
              const Text('🆘', style: TextStyle(fontSize: 20)),
              const SizedBox(width: 10),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(t(context).tr('reportSosIncident'), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFFB91C1C))),
                Text(t(context).tr('clickToReportProblem'), style: const TextStyle(fontSize: 11, color: Color(0xFF991B1B))),
              ])),
              const Text('›', style: TextStyle(fontSize: 16, color: Color(0xFFB91C1C))),
            ]),
          ),
        ),
      );
    }

    return Align(
      alignment: msg.isBot ? Alignment.centerLeft : Alignment.centerRight,
      child: Container(
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.8),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        margin: const EdgeInsets.only(bottom: 8),
        decoration: BoxDecoration(
          color: msg.isBot ? Colors.white : MotoGoColors.green,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(16), topRight: const Radius.circular(16),
            bottomLeft: Radius.circular(msg.isBot ? 4 : 16),
            bottomRight: Radius.circular(msg.isBot ? 16 : 4),
          ),
          boxShadow: [BoxShadow(color: MotoGoColors.black.withValues(alpha: 0.06), blurRadius: 4)],
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (msg.images.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Wrap(spacing: 6, runSpacing: 6, children: [
                for (final img in msg.images)
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Image.memory(img, width: 120, fit: BoxFit.cover),
                  ),
              ]),
            ),
          Text(msg.text, style: const TextStyle(fontSize: 13, color: MotoGoColors.black, height: 1.5)),
          // Neodeslaná zpráva: text i fotky zůstávají, jedním klepnutím znovu.
          if (msg.failed)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: GestureDetector(
                onTap: _sending ? null : () => _retry(msg),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.refresh, size: 16, color: MotoGoColors.black),
                  const SizedBox(width: 4),
                  Text(t(context).tr('eoRetry'),
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: MotoGoColors.black)),
                ]),
              ),
            ),
        ]),
      ),
    );
  }
}

class _ChatMsg {
  final String text;
  final bool isBot;
  final bool isSosHint;
  final List<Uint8List> images;

  /// Zpráva zákazníka, která neodešla (ukáže „Zkusit znovu").
  bool failed = false;

  /// Chybová / SOS bublina patřící k neodeslané zprávě (při opakování zmizí).
  final _ChatMsg? errorFor;
  _ChatMsg({required this.text, required this.isBot, this.isSosHint = false, this.images = const [], this.errorFor});
}

/// Platforma pro agenta podle běžícího zařízení (oba stromy stejný kód).
String aiAgentPlatform() => defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';

String? _aiAppVersion;

/// Verze appky `verze+build` (stejně jako hlášení chyb); bez pluginu
/// (testy) `unknown`.
Future<String> aiAgentAppVersion() async {
  if (_aiAppVersion != null) return _aiAppVersion!;
  try {
    final info = await PackageInfo.fromPlatform().timeout(const Duration(seconds: 2));
    return _aiAppVersion = '${info.version}+${info.buildNumber}';
  } catch (_) {
    return 'unknown';
  }
}
