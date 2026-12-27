<?php

/**
 * Messages in the client's language (Core/Lang.php). No database needed:
 *   php tests/lang_test.php
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require dirname(__DIR__) . '/app/Core/Lang.php';

use App\Core\Lang;

$failed = 0;
function same(string $name, mixed $got, mixed $want): void
{
    global $failed;
    $ok = $got === $want;
    $failed += $ok ? 0 : 1;
    echo ($ok ? '  ok    ' : '  FAIL  ') . $name . ($ok ? '' : "\n    got  " . var_export($got, true) . "\n    want " . var_export($want, true)) . "\n";
}
function ask(?string $cookie, ?string $header = null): void
{
    $_COOKIE = $cookie === null ? [] : ['xcity_lang' => $cookie];
    unset($_SERVER['HTTP_ACCEPT_LANGUAGE']);
    if ($header !== null) {
        $_SERVER['HTTP_ACCEPT_LANGUAGE'] = $header;
    }
}
$message = fn (string $text, int $status = 400, array $more = []) => Lang::answer(['message' => $text] + $more, $status)['message'];

ask(null, 'ar-EG,ar;q=0.9,en;q=0.8');
same('a browser header alone changes nothing', $message('Cart is empty'), 'Cart is empty');
ask(null);
same('no language asked changes nothing', $message('السلة'), 'السلة');

ask('ar');
same('English message in Arabic', $message('Cart is empty'), 'السلة فارغة.');
same('values are kept', $message("Not enough stock for \"قميص\". Available: 2, requested: 5"), 'الكمية غير متوفرة من «قميص». المتاح: 2، المطلوب: 5');
same('technical error is plain Arabic', $message('Paymob order retrieval returned HTTP 500'), 'تعذر تنفيذ الطلب. راجع البيانات وحاول مرة أخرى.');
same('unknown success is plain Arabic', $message('Brands fetched successfully', 200), 'تم بنجاح');
same('the original stays in message_en', Lang::answer(['message' => 'Cart is empty'], 400)['message_en'], 'Cart is empty');
same('Arabic stays', $message('اسم المستخدم مطلوب'), 'اسم المستخدم مطلوب');

ask('en');
same('message_en wins', $message('حدث خطأ', 500, ['message_en' => 'Something went wrong']), 'Something went wrong');
$fields = (array) Lang::answer(['message' => 'x', 'errors' => (object) ['email' => ['message' => 'مطلوب', 'message_en' => 'Email is required']]], 422)['errors'];
same('field errors too', $fields['email']['message'], 'Email is required');
same('stored notification', Lang::text('وصلك طلب جديد رقم ORD-12'), 'You have a new order, number ORD-12');
same('two values', Lang::text('تم تأكيد دفع إيجار المتجر بنجاح للفترة من 2026-12-01 إلى 2027-01-01.'), 'The rent for 2026-12-01 to 2027-01-01 was paid.');
same("a person's own text stays", Lang::text('محل أحمد'), 'محل أحمد');

ask(null, 'en');
same('the app asks by header', Lang::text('طلب جديد'), 'New order');

echo $failed ? "\n$failed failed\n" : "\nall passed\n";
exit($failed ? 1 : 0);
