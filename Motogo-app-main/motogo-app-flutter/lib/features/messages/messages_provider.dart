import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth_guard.dart';
import '../../core/guarded_stream.dart';
import '../../core/realtime_resilience.dart';
import '../../core/supabase_client.dart';
import '../auth/auth_provider.dart';

/// Message thread from message_threads table.
class MessageThread {
  final String id;
  final String? subject;
  final String channel;
  final String status; // open, closed
  final DateTime? lastMessageAt;
  final DateTime createdAt;
  final List<Message> messages;

  MessageThread({
    required this.id, this.subject, required this.channel,
    required this.status, this.lastMessageAt, required this.createdAt,
    this.messages = const [],
  });

  factory MessageThread.fromJson(Map<String, dynamic> json) {
    final msgs = (json['messages'] as List?)
        ?.map((e) => Message.fromJson(e as Map<String, dynamic>))
        .toList() ?? [];
    msgs.sort((a, b) => a.createdAt.compareTo(b.createdAt));
    return MessageThread(
      id: json['id'] as String,
      subject: json['subject'] as String?,
      channel: json['channel'] as String? ?? 'app',
      status: json['status'] as String? ?? 'open',
      lastMessageAt: json['last_message_at'] != null ? DateTime.parse(json['last_message_at'] as String) : null,
      createdAt: DateTime.parse(json['created_at'] as String),
      messages: msgs,
    );
  }

  bool get isClosed => status == 'closed';
  int get unreadCount => messages.where((m) => m.direction == 'admin' && m.readAt == null).length;
  Message? get lastMessage => messages.isNotEmpty ? messages.last : null;
}

/// Single message from messages table.
class Message {
  final String id;
  final String? content;
  final String direction; // customer, admin
  final DateTime? readAt;
  final DateTime createdAt;

  Message({required this.id, this.content, required this.direction, this.readAt, required this.createdAt});

  factory Message.fromJson(Map<String, dynamic> json) => Message(
    id: json['id'] as String,
    content: json['content'] as String?,
    direction: json['direction'] as String? ?? 'admin',
    readAt: json['read_at'] != null ? DateTime.parse(json['read_at'] as String) : null,
    createdAt: DateTime.parse(json['created_at'] as String),
  );

  bool get isCustomer => direction == 'customer';
}

/// Admin notification message from admin_messages table.
class AdminMessage {
  final String id;
  final String? title;
  final String? message;
  final String? type; // sos_response, info, voucher, replacement, tow, thanks
  final bool read;
  final DateTime createdAt;

  /// Volitelné překlady `{lang: text}` (sloupce `title_translations` /
  /// `message_translations` — až je DB bude mít; do té doby prázdné a
  /// zobrazí se `title` / `message` tak, jak je).
  final Map<String, dynamic> titleTranslations;
  final Map<String, dynamic> messageTranslations;

  AdminMessage({required this.id, this.title, this.message, this.type, this.read = false, required this.createdAt,
      this.titleTranslations = const {}, this.messageTranslations = const {}});

  factory AdminMessage.fromJson(Map<String, dynamic> json) => AdminMessage(
    id: json['id'] as String,
    title: json['title'] as String?,
    message: json['message'] as String?,
    type: json['type'] as String?,
    read: json['read'] as bool? ?? false,
    createdAt: DateTime.parse(json['created_at'] as String),
    titleTranslations: json['title_translations'] is Map
        ? Map<String, dynamic>.from(json['title_translations'] as Map) : const {},
    messageTranslations: json['message_translations'] is Map
        ? Map<String, dynamic>.from(json['message_translations'] as Map) : const {},
  );

  static String? _pick(Map<String, dynamic> tr, String lang, String? base) {
    final v = tr[lang];
    return (v is String && v.trim().isNotEmpty) ? v : base;
  }

  String? titleFor(String lang) => _pick(titleTranslations, lang, title);
  String? messageFor(String lang) => _pick(messageTranslations, lang, message);

  String get icon => switch (type) {
    'sos_response' || 'sos_auto' => '🚑',
    'accident_response' => '⚠️',
    'replacement' => '🛠️',
    'tow' => '🚚',
    'info' => 'ℹ️',
    'thanks' => '🙏',
    'voucher' => '🎁',
    'door_codes' => '🔑',
    _ => '📩',
  };
}

/// Threads with realtime — mirrors apiFetchMyThreads + realtime subscription.
final threadsProvider = StreamProvider<List<MessageThread>>((ref) => guardedStream(() async* {
  final user = MotoGoSupabase.currentUser;
  if (user == null) { yield []; return; }

  yield await _fetchThreads(user.id);

  // Výpadek spojení provider neshodí na celou session (viz resilientRealtime).
  yield* resilientRealtime(
    () => MotoGoSupabase.client
        .from('message_threads')
        .stream(primaryKey: ['id'])
        .eq('customer_id', user.id),
    () => _fetchThreads(user.id),
  );
}));

Future<List<MessageThread>> _fetchThreads(String userId) async {
  try {
    final res = await MotoGoSupabase.client
        .from('message_threads')
        .select('*, messages(*)')
        .eq('customer_id', userId)
        .order('last_message_at', ascending: false);
    return (res as List).map((e) => MessageThread.fromJson(e)).toList();
  } catch (e) {
    if (await handleAuthError(e)) return [];
    rethrow;
  }
}

/// Admin messages (notifications) — mirrors apiFetchAdminMessages.
/// Sleduje přihlášeného uživatele (odznak nepřečtených visí trvale na AppShell
/// → po přihlášení/odhlášení se musí znovu vytvořit; select jen na user.id, aby
/// obnovení tokenu stream nepřestavovalo).
final adminMessagesProvider = StreamProvider<List<AdminMessage>>((ref) => guardedStream(() async* {
  ref.watch(authStateProvider.select((s) => s.valueOrNull?.user.id));
  final user = MotoGoSupabase.currentUser;
  if (user == null) { yield []; return; }

  yield await _fetchAdminMessages(user.id);

  // Realtime stream nese při každé změně celý seznam řádků uživatele →
  // bez dalšího dotazu (hromadné „přečteno“ = N událostí, ne N dotazů).
  // Výpadek spojení provider neshodí (odznak by spadl na 0 na celou session).
  yield* resilientRealtime(
    () => MotoGoSupabase.client
        .from('admin_messages')
        .stream(primaryKey: ['id'])
        .eq('user_id', user.id),
    () => _fetchAdminMessages(user.id),
    map: (rows) => rows.map((e) => AdminMessage.fromJson(e)).toList()
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt)),
  );
}));

Future<List<AdminMessage>> _fetchAdminMessages(String userId) async {
  try {
    final res = await MotoGoSupabase.client
        .from('admin_messages')
        .select()
        .eq('user_id', userId)
        .order('created_at', ascending: false);
    return (res as List).map((e) => AdminMessage.fromJson(e)).toList();
  } catch (e) {
    if (await handleAuthError(e)) return [];
    rethrow;
  }
}

/// Počet nepřečtených oznámení (admin_messages.read ≠ true) — odznak na záložce
/// Domů a u „Zprávy z Moto Go“ v menu. Odpovědi z konverzací sem bridge zrcadlí.
final adminUnreadCountProvider = Provider<int>((ref) =>
    ref.watch(adminMessagesProvider).valueOrNull?.where((m) => !m.read).length ?? 0);

/// Unread message count — mirrors get_unread_thread_message_count RPC.
final unreadCountProvider = FutureProvider<int>((ref) async {
  final user = MotoGoSupabase.currentUser;
  if (user == null) return 0;
  try {
    final res = await MotoGoSupabase.client.rpc('get_unread_thread_message_count', params: {'p_customer_id': user.id});
    return (res as num?)?.toInt() ?? 0;
  } catch (_) {
    return 0;
  }
});

/// Send customer message — INSERT into messages with direction='customer'.
/// Returns null on success or the error (pro `FriendlyError`) on failure.
Future<Object?> sendMessage(String threadId, String content) async {
  try {
    await MotoGoSupabase.client.from('messages').insert({
      'thread_id': threadId,
      'content': content,
      'direction': 'customer',
    });
    // Update thread last_message_at
    await MotoGoSupabase.client.from('message_threads').update({
      'last_message_at': DateTime.now().toUtc().toIso8601String(),
    }).eq('id', threadId);
    return null;
  } catch (e) {
    return e;
  }
}

/// Mark thread messages as read — direct UPDATE on messages table.
/// DB: messages(id, thread_id, direction, content, read_at, created_at)
Future<void> markThreadRead(String threadId) async {
  try {
    await MotoGoSupabase.client
        .from('messages')
        .update({'read_at': DateTime.now().toUtc().toIso8601String()})
        .eq('thread_id', threadId)
        .eq('direction', 'admin')
        .isFilter('read_at', null);
  } catch (_) {}
}

/// Mark admin notification as read — RLS: user UPDATE (own).
Future<void> markAdminMessageRead(String id) async {
  try {
    await MotoGoSupabase.client
        .from('admin_messages')
        .update({'read': true})
        .eq('id', id);
  } catch (_) {}
}

/// Označí všechna oznámení přihlášeného uživatele jako přečtená (tlačítko
/// „Označit vše jako přečtené“). `read` je nullable → NULL se bere jako
/// nepřečtené, proto filtr `read IS NOT TRUE` (ne `= false`). RLS: vlastní řádky.
Future<void> markAllAdminMessagesRead() async {
  final user = MotoGoSupabase.currentUser;
  if (user == null) return;
  try {
    await MotoGoSupabase.client
        .from('admin_messages')
        .update({'read': true})
        .eq('user_id', user.id)
        .not('read', 'is', true);
  } catch (_) {}
}

/// Create new thread — mirrors _createNewThreadWithSubject.
/// Chybu HÁZE — volající ji ukáže (dřív spadla potichu do zóny).
Future<String?> createThread(String subject) async {
  final user = MotoGoSupabase.currentUser;
  if (user == null) return null;
  final res = await MotoGoSupabase.client.from('message_threads').insert({
    'customer_id': user.id,
    'channel': 'app',
    'status': 'open',
    'subject': subject,
    // UTC s označením zóny (místní čas bez zóny by Postgres uložil o 1–2 h dopředu).
    'last_message_at': DateTime.now().toUtc().toIso8601String(),
  }).select('id').single();
  return res['id'] as String;
}
