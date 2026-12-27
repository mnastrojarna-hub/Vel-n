import 'dart:async';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/core/crash_report_service.dart';
import 'package:motogo_app/core/guarded_stream.dart';

/// Hlášení „pádů“ z Velínu 12/2026: appka nespadla, jen chyba rozpracovaného
/// načtení propadla do globálního hlášení (viz `guardedStream`).
class _Down implements Exception {
  @override
  String toString() => 'PostgrestException(message: , code: 504, details: Gateway Timeout, hint: null)';
}

Future<List<int>> _failingFetch() async {
  await Future<void>.delayed(const Duration(milliseconds: 5));
  throw _Down();
}

/// Spustí [body] ve vlastní zóně a vrátí chyby, které by appka nahlásila jako
/// nezachycené (`unhandled_async`).
Future<List<Object>> _leaks(Future<void> Function(ProviderContainer c) body) async {
  final leaked = <Object>[];
  await runZonedGuarded(() async {
    final c = ProviderContainer();
    await body(c);
    await Future<void>.delayed(const Duration(milliseconds: 60));
    c.dispose();
    await Future<void>.delayed(const Duration(milliseconds: 20));
  }, (e, _) => leaked.add(e));
  return leaked;
}

void main() {
  group('guardedStream', () {
    test('bez obalu: znovunačtení během načítání pustí chybu ven (příčina hlášení)', () async {
      final raw = StreamProvider<List<int>>((ref) async* {
        yield await _failingFetch();
      });
      final leaked = await _leaks((c) async {
        c.listen(raw, (_, __) {});
        await Future<void>.delayed(const Duration(milliseconds: 1));
        c.invalidate(raw);
      });
      expect(leaked, isNotEmpty);
    });

    test('s obalem: znovunačtení ani zrušení během načítání nic nepustí', () async {
      final safe = StreamProvider<List<int>>((ref) => guardedStream(() async* {
            yield await _failingFetch();
          }));
      final dep = FutureProvider<List<int>>((ref) async => ref.watch(safe.future));
      AsyncValue<List<int>>? last;
      final leaked = await _leaks((c) async {
        c.listen(safe, (_, n) => last = n);
        c.listen(dep, (_, __) {});
        await Future<void>.delayed(const Duration(milliseconds: 1));
        c.invalidate(safe);
        await Future<void>.delayed(const Duration(milliseconds: 2));
        c.invalidate(safe);
        c.invalidate(dep);
      });
      expect(leaked, isEmpty);
      // Chyba živého načtení se na obrazovku dál dostane („Zkusit znovu“).
      expect(last?.hasError, isTrue);
    });

    test('data, chyba i konec se předají beze změny', () async {
      final events = <String>[];
      final done = Completer<void>();
      guardedStream<int>(() async* {
        yield 1;
        yield 2;
        throw StateError('x');
      }).listen((v) => events.add('$v'), onError: (Object e) => events.add('chyba'), onDone: done.complete);
      await done.future;
      expect(events, ['1', '2', 'chyba']);
    });

    test('zrušení odběru zastaví i zdroj', () async {
      var cancelled = false;
      final src = StreamController<int>(onCancel: () => cancelled = true);
      final sub = guardedStream<int>(() => src.stream).listen((_) {});
      src.add(1);
      await Future<void>.delayed(Duration.zero);
      await sub.cancel();
      expect(cancelled, isTrue);
      await src.close();
    });

    test('každý živý seznam (async* provider) jde přes obal', () {
      final bare = <String>[];
      for (final f in Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart'))) {
        final lines = f.readAsLinesSync();
        for (var i = 0; i < lines.length; i++) {
          final l = lines[i];
          if (!l.trimRight().endsWith('async* {')) continue;
          final head = '${i > 0 ? lines[i - 1] : ''}$l';
          if (head.contains('StreamProvider') && !l.contains('guardedStream(')) bare.add('${f.path}:${i + 1}');
        }
      }
      expect(bare, isEmpty, reason: 'async* provider bez guardedStream: $bare');
    });
  });

  group('zařazení hlášení', () {
    CrashSeverity of(String type, String msg) => CrashReportService.severityFor(type, msg);

    test('přechodná chyba serveru a živého spojení není pád', () {
      expect(of('PostgrestException', 'PostgrestException(message: , code: 504, details: Gateway Timeout, hint: null)'), CrashSeverity.warning);
      expect(of('PostgrestException', 'PostgrestException(message: , code: 502, details: Bad Gateway, hint: null)'), CrashSeverity.warning);
      expect(of('PostgrestException', 'PostgrestException(message: , code: 503, details: Service Unavailable, hint: null)'), CrashSeverity.warning);
      expect(of('RealtimeSubscribeException', 'RealtimeSubscribeException(status: timedOut, details: null)'), CrashSeverity.warning);
    });

    test('skutečné chyby zůstávají kritické', () {
      expect(of('StateError', 'Bad state: No element'), CrashSeverity.critical);
      expect(of('PostgrestException', 'PostgrestException(message: permission denied for table bookings, code: 42501, details: Forbidden, hint: null)'), CrashSeverity.critical);
      expect(of('FlutterError', "LateInitializationError: Field '_x' has not been initialized."), CrashSeverity.critical);
    });

    test('nižší závažnost se nezvyšuje', () {
      expect(CrashReportService.severityFor('StateError', 'x', CrashSeverity.error), CrashSeverity.error);
    });
  });
}
