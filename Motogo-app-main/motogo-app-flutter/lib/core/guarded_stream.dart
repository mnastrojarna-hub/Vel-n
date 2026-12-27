import 'dart:async';

/// Obal těla `async*` provideru (živé seznamy: motorky, rezervace, kódy dveří,
/// zprávy, SOS, plovoucí tlačítka).
///
/// Když se provider zruší nebo znovu načítá (`invalidate`) dřív, než jeho
/// rozpracovaný dotaz doběhne, a ten dotaz pak selže (504 ze serveru, výpadek
/// spojení), vrátí Dart chybu zrušeného generátoru ve výsledku `cancel()`.
/// Riverpod na ten výsledek nečeká → chyba propadla do globálního hlášení jako
/// „kritický pád" (`unhandled_async`), přestože appka běžela dál a nové
/// načtení už běželo (hlášení z Androidu 12/2026: `PostgrestException` 504
/// v katalogu motorek hned po startu).
///
/// Data i chyby živého provideru se předávají beze změny — zahodí se jen
/// chyba, na kterou už nikdo nečeká.
Stream<T> guardedStream<T>(Stream<T> Function() body) {
  StreamSubscription<T>? sub;
  late final StreamController<T> ctrl;
  ctrl = StreamController<T>(
    onListen: () {
      sub = body().listen(ctrl.add, onError: ctrl.addError, onDone: ctrl.close);
    },
    onPause: () => sub?.pause(),
    onResume: () => sub?.resume(),
    onCancel: () {
      sub?.cancel().ignore();
    },
  );
  return ctrl.stream;
}
