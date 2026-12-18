import 'package:flutter_test/flutter_test.dart';
import 'package:motogo_app/features/documents/legal_sample.dart';

void main() {
  test('vzor smlouvy: nevyplněné značky → pomlčka, CSS zůstává', () {
    final out = stripDocPlaceholders('<style>p{margin:0}</style><p>č. {{subscription_number}} / {{ customer_name }}</p>');
    expect(out.contains('{{'), isFalse);
    expect(out.contains('p{margin:0}'), isTrue);
    expect('—'.allMatches(out).length, 2);
  });
}
