import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import 'package:supabase_flutter/supabase_flutter.dart' show AuthException;

import '../../core/auth_guard.dart';
import '../../core/guarded_stream.dart';
import '../../core/realtime_resilience.dart';
import '../../core/supabase_client.dart';
import '../reservations/reservation_models.dart';
import '../reservations/reservation_provider.dart';

/// SOS je v appce vidět JEN při aktivní rezervaci (`Reservation.sosAllowed`).
final hasActiveRentalProvider = Provider<bool>((ref) {
  final list = ref.watch(reservationsProvider).valueOrNull ?? const <Reservation>[];
  return list.any((r) => r.sosAllowed);
});

/// SOS incident types — matches CHECK constraint on sos_incidents.type.
class SosType {
  static const theft = 'theft';
  static const accidentMinor = 'accident_minor';
  static const accidentMajor = 'accident_major';
  static const breakdownMinor = 'breakdown_minor';
  static const breakdownMajor = 'breakdown_major';
  static const defectQuestion = 'defect_question';
  static const locationShare = 'location_share';
  static const other = 'other';
}

/// Customer fault state — mirrors _sosFault from ui-sos-core.js.
/// null = breakdown (always free), false = not-at-fault, true = at-fault.
final sosFaultProvider = StateProvider<bool?>((ref) => null);

/// Customer decision after immobile screen.
enum SosCustomerDecision { replacement, endRide }

/// Whether the motorcycle was secured (for theft).
/// true = secured (free replacement), false = unsecured (paid).
final sosTheftSecuredProvider = StateProvider<bool?>((ref) => null);

/// Done screen context — determines which done variant to show.
enum SosDoneType {
  accidentMinor,      // Lehká nehoda → "Šťastnou cestu"
  theftReported,      // Krádež nahlášena
  towOrdered,         // Odtah objednán (end ride)
  towFree,            // Odtah zdarma (porucha/nezaviněná)
  replacementFree,    // Náhrada zdarma objednána
  replacementPaid,    // Náhrada zaplacena
  breakdownMinor,     // Drobná závada → "Šťastnou cestu"
  serviceSelf,        // Servis na vlastní pěst
  generic,            // Fallback
}

final sosDoneTypeProvider = StateProvider<SosDoneType>((ref) => SosDoneType.generic);

/// Optional model name for done screen (replacement flow).
final sosDoneModelProvider = StateProvider<String?>((ref) => null);

/// Optional total paid for done screen.
final sosDonePaidProvider = StateProvider<double?>((ref) => null);

/// SOS incident from Supabase.
class SosIncident {
  final String id;
  final String type;
  final String status; // reported, acknowledged, in_progress, resolved, closed
  final String? title;
  final String? description;
  final bool? motoRideable;
  final bool? customerFault;
  final String? replacementStatus;
  final String? assignedTo;
  final String? contactPhone;
  final String? bookingId;
  final String? motoId; // the bike of the incident (left out of the replacement list)
  final List<String> photos;
  final DateTime createdAt;
  final DateTime? resolvedAt;
  final DateTime? bookingEndDate; // from joined booking

  SosIncident({
    required this.id, required this.type, required this.status,
    this.title, this.description, this.motoRideable, this.customerFault,
    this.replacementStatus, this.assignedTo, this.contactPhone,
    this.bookingId,
    this.motoId,
    this.photos = const [], required this.createdAt, this.resolvedAt,
    this.bookingEndDate,
  });

  factory SosIncident.fromJson(Map<String, dynamic> json) => SosIncident(
    id: json['id'] as String,
    type: json['type'] as String? ?? 'other',
    status: json['status'] as String? ?? 'reported',
    title: json['title'] as String?,
    description: json['description'] as String?,
    motoRideable: json['moto_rideable'] as bool?,
    customerFault: json['customer_fault'] as bool?,
    replacementStatus: json['replacement_status'] as String?,
    assignedTo: json['assigned_to'] as String?,
    contactPhone: json['contact_phone'] as String?,
    bookingId: json['booking_id'] as String?,
    motoId: json['moto_id'] as String?,
    photos: (json['photos'] as List?)?.map((e) => e.toString()).toList() ?? [],
    createdAt: DateTime.parse(json['created_at'] as String),
    bookingEndDate: json['bookings']?['end_date'] != null
        ? DateTime.tryParse(json['bookings']['end_date'] as String)
        : null,
    resolvedAt: json['resolved_at'] != null ? DateTime.parse(json['resolved_at'] as String) : null,
  );

  bool get isActive => !['resolved', 'closed'].contains(status);
  bool get isSerious => !['breakdown_minor', 'defect_question', 'location_share', 'other'].contains(type);

  /// Náhradní motorka se nabízí JEN když je motorka nepojízdná / odcizená.
  /// U „pokračuji dál" incidentů (lehká nehoda / drobná závada) se NENABÍZÍ.
  bool get offersReplacement =>
      ['accident_major', 'breakdown_major', 'theft'].contains(type);

  /// „Jedu dál" incidenty — zákazník zvolil pokračovat v jízdě
  /// (lehká nehoda / drobná závada). U nich nabízíme tlačítko „Jedu dál".
  bool get isMinorContinue =>
      ['accident_minor', 'breakdown_minor'].contains(type);
}

/// SOS timeline entry.
class SosTimelineEntry {
  final String id;
  final String action;
  final String? description;
  final DateTime createdAt;

  SosTimelineEntry({required this.id, required this.action, this.description, required this.createdAt});

  factory SosTimelineEntry.fromJson(Map<String, dynamic> json) => SosTimelineEntry(
    id: json['id'] as String,
    action: json['action'] as String? ?? '',
    description: json['description'] as String?,
    createdAt: DateTime.parse(json['created_at'] as String),
  );
}

/// Active SOS incident for current user (realtime).
///
/// Výpadek realtime spojení (websocket, chvíle bez signálu) už provider
/// neshodí do chyby na celou session (dřív zmizel banner aktivního incidentu
/// a detail ukazoval „vyřešeno"): drží poslední data a znovu se připojí.
final activeSosProvider = StreamProvider<SosIncident?>((ref) => guardedStream(() async* {
  final user = MotoGoSupabase.currentUser;
  if (user == null) { yield null; return; }

  yield await _fetchActiveIncident(user.id);

  yield* resilientRealtime(
    () => MotoGoSupabase.client
        .from('sos_incidents')
        .stream(primaryKey: ['id'])
        .eq('user_id', user.id),
    () => _fetchActiveIncident(user.id),
  );
}));

Future<SosIncident?> _fetchActiveIncident(String userId) async {
  try {
    final res = await MotoGoSupabase.client
        .from('sos_incidents')
        .select('*, bookings(end_date)')
        .eq('user_id', userId)
        .not('status', 'in', '("resolved","closed")')
        .order('created_at', ascending: false)
        .limit(1)
        .maybeSingle();
    return res != null ? SosIncident.fromJson(res) : null;
  } catch (e) {
    if (await handleAuthError(e)) return null;
    rethrow;
  }
}

/// Timeline entries for an incident (realtime).
final sosTimelineProvider = StreamProvider.family<List<SosTimelineEntry>, String>((ref, incidentId) => guardedStream(() async* {
  yield await _fetchTimeline(incidentId);
  yield* resilientRealtime(
    () => MotoGoSupabase.client
        .from('sos_timeline')
        .stream(primaryKey: ['id'])
        .eq('incident_id', incidentId),
    () => _fetchTimeline(incidentId),
  );
}));

Future<List<SosTimelineEntry>> _fetchTimeline(String incidentId) async {
  final res = await MotoGoSupabase.client
      .from('sos_timeline')
      .select()
      .eq('incident_id', incidentId)
      .order('created_at');
  return (res as List).map((e) => SosTimelineEntry.fromJson(e)).toList();
}

/// ID posledního nahlášeného incidentu v této session — done obrazovka z něj
/// ukazuje referenční číslo („Incident #AB12CD34"), aby zákazník měl při
/// telefonátu s operátorem (i se složkami IZS) co uvést.
String? lastSosIncidentId;

/// Create SOS incident via direct INSERT — matches original Capacitor app
/// (api-messaging.js: apiCreateSosIncident).
/// RLS allows customer INSERT on sos_incidents (user_id = uid).
/// Throws on error so callers can display the actual error message.
Future<String> createSosIncident({
  required String type,
  required String description,
  String? bookingId,
  String? motoId,
  bool? isFault,
  double? lat,
  double? lng,
}) async {
  // Check for existing active serious incident
  final user = MotoGoSupabase.currentUser;
  if (user == null) {
    throw const AuthException('not_authenticated', statusCode: '401');
  }

  final existing = await MotoGoSupabase.client
      .from('sos_incidents')
      .select('id')
      .eq('user_id', user.id)
      .not('status', 'in', '("resolved","closed")')
      .inFilter('type', ['theft', 'accident_minor', 'accident_major', 'breakdown_major'])
      .limit(1)
      .maybeSingle();

  if (existing != null) {
    lastSosIncidentId = existing['id'] as String;
    return existing['id'] as String;
  }

  // Find active booking if not provided
  bookingId ??= await _findActiveBookingId(user.id);
  if (bookingId != null && motoId == null) {
    motoId = await _findMotoId(bookingId);
  }

  // Direct INSERT — original app uses this instead of RPC
  final data = <String, dynamic>{
    'user_id': user.id,
    'type': type,
    'status': 'reported',
    'description': description,
  };
  if (bookingId != null) data['booking_id'] = bookingId;
  if (motoId != null) data['moto_id'] = motoId;
  if (lat != null) data['latitude'] = lat;
  if (lng != null) data['longitude'] = lng;
  if (isFault != null) data['customer_fault'] = isFault;

  final res = await MotoGoSupabase.client
      .from('sos_incidents')
      .insert(data)
      .select()
      .single();

  lastSosIncidentId = res['id'] as String;
  return res['id'] as String;
}

/// Jen právě probíhající pronájem (stejně jako `Reservation.sosAllowed`) —
/// nikdy nadcházející rezervace.
Future<String?> _findActiveBookingId(String userId) async {
  final res = await MotoGoSupabase.client.from('bookings')
      .select('id, status, payment_status, start_date, end_date, ended_by_sos, booking_kind')
      .eq('user_id', userId)
      .inFilter('status', ['active', 'reserved'])
      .order('created_at', ascending: false);
  // Výpůjčka jen výbavy SOS nemá (GEAR_RENTAL_APP.md §5).
  final rows = (res as List).cast<Map<String, dynamic>>()
      .where((b) => b['ended_by_sos'] != true && b['booking_kind'] != 'gear').toList();
  final picked = rows.where((b) => b['status'] == 'active');
  if (picked.isNotEmpty) return picked.first['id'] as String?;
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  for (final b in rows) {
    if (!sosPaidStates.contains(b['payment_status'])) continue;
    final s = DateTime.tryParse(b['start_date']?.toString() ?? '');
    final e = DateTime.tryParse(b['end_date']?.toString() ?? '');
    if (s == null || e == null) continue;
    if (!today.isBefore(DateTime(s.year, s.month, s.day)) &&
        !today.isAfter(DateTime(e.year, e.month, e.day))) {
      return b['id'] as String?;
    }
  }
  return null;
}

Future<String?> _findMotoId(String bookingId) async {
  final res = await MotoGoSupabase.client.from('bookings')
      .select('moto_id').eq('id', bookingId).maybeSingle();
  return res?['moto_id'] as String?;
}

/// Upload SOS photos — mirrors uploadSOSPhotos from sos-photo.js.
/// Nahraje fotky k incidentu. Zákazníka v nouzi NIKDY nedrží déle než
/// [budget] (slabé LTE: dřív až minuty pod nezavíratelným „Nahrávám
/// fotky…"). Každá fotka má vlastní pokus — úspěšné se k incidentu uloží,
/// i když jiné selžou. Vrací adresy fotek, které jsou opravdu u incidentu;
/// méně než [photos] = zbytek ať zákazník pošle ve Zprávách.
Future<List<String>> uploadSosPhotos(String incidentId, List<XFile> photos,
    {Duration budget = const Duration(seconds: 40)}) async {
  final deadline = DateTime.now().add(budget);
  final urls = <String>[];
  for (var i = 0; i < photos.length; i++) {
    final left = deadline.difference(DateTime.now());
    if (left < const Duration(seconds: 2)) break;
    try {
      final bytes = await photos[i].readAsBytes();
      final path = '$incidentId/${DateTime.now().millisecondsSinceEpoch}-$i.jpg';
      await MotoGoSupabase.client.storage
          .from('sos-photos')
          .uploadBinary(path, bytes)
          .timeout(left);
      urls.add(MotoGoSupabase.client.storage.from('sos-photos').getPublicUrl(path));
    } catch (_) {/* další fotka; chybějící pošle zákazník ve Zprávách */}
  }
  if (urls.isEmpty) return urls;
  try {
    await MotoGoSupabase.client
        .from('sos_incidents')
        .update({'photos': urls})
        .eq('id', incidentId)
        .timeout(const Duration(seconds: 10));
    return urls;
  } catch (_) {
    // Fotky jsou nahrané, ale incident o nich neví → pro zákazníka neodeslané.
    return const [];
  }
}

/// End ride + request tow — mirrors sosEndRide() from ui-sos-core.js.
/// Sets customer_decision='end_ride', requests tow, ends booking.
/// Chybu HÁZE — volající nesmí ukázat „Odtah objednán", když se žádost
/// neuložila (Velín by o odtahu nevěděl).
Future<void> sosEndRide(String incidentId, {required bool isFault}) async {
  {
    await MotoGoSupabase.client.from('sos_incidents').update({
      'customer_decision': 'end_ride',
      'moto_rideable': false,
    }).eq('id', incidentId);

    // Request tow via timeline entry (admin picks it up)
    final faultLabel = isFault ? 'zaviněná' : 'nezaviněná / porucha';
    await MotoGoSupabase.client.from('sos_timeline').insert({
      'incident_id': incidentId,
      'action': 'Zákazník ukončuje jízdu — žádá odtah ($faultLabel)',
    });
  }
}

/// Customer continues the ride after a minor incident ("Jedu dál").
/// Records moto as rideable + a timeline entry so Velín sees the decision.
/// Chybu HÁZE (viz [sosEndRide]).
Future<void> sosContinueRide(String incidentId) async {
  {
    await MotoGoSupabase.client.from('sos_incidents').update({
      'customer_decision': 'continue',
      'moto_rideable': true,
    }).eq('id', incidentId);

    await MotoGoSupabase.client.from('sos_timeline').insert({
      'incident_id': incidentId,
      'action': 'Zákazník pokračuje v jízdě (jedu dál)',
    });
  }
}

/// Check if booking had delivery (customer picked up at location).
/// Returns true if delivery was used → tow is free.
/// Returns false if customer was returning to branch → tow is paid.
Future<bool> checkBookingHadDelivery(String? bookingId) async {
  if (bookingId == null) return false;
  try {
    final res = await MotoGoSupabase.client.from('bookings')
        .select('delivery_fee')
        .eq('id', bookingId)
        .maybeSingle();
    if (res == null) return false;
    final fee = res['delivery_fee'];
    return fee != null && (fee as num) > 0;
  } catch (_) {
    return false;
  }
}

/// Upload service invoice photo — attached to breakdown incident.
/// Chybu HÁZE, ať zákazník ví proč (síť / oprávnění) a co dál.
Future<String> uploadServiceInvoice(String incidentId, XFile photo) async {
  {
    final bytes = await photo.readAsBytes();
    final path = '$incidentId/invoice-${DateTime.now().millisecondsSinceEpoch}.jpg';
    await MotoGoSupabase.client.storage.from('sos-photos').uploadBinary(path, bytes);
    final url = MotoGoSupabase.client.storage.from('sos-photos').getPublicUrl(path);

    await MotoGoSupabase.client.from('sos_timeline').insert({
      'incident_id': incidentId,
      'action': 'Zákazník nahrál fakturu za servis',
      'description': url,
    });
    return url;
  }
}
