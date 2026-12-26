<?php

// The marks around the names keep them left to right inside an Arabic sentence.
return [
    // While the domain is typed
    'empty' => 'اكتب اسم الدومين.',
    'address' => "هذا عنوان سيرفر. اكتب اسم دومين مثل \u{2066}shop.example.com\u{2069}.",
    'one_word' => "الاسم بلا امتداد. اكتبه كاملًا مثل \u{2066}shop.example.com\u{2069}.",
    'private' => 'هذا الاسم يعمل داخل الشبكات الخاصة فقط.',
    'invalid' => "هذا ليس اسم دومين. استخدم حروفًا وأرقامًا وشرطات مثل \u{2066}shop.example.com\u{2069}.",
    'reserved' => 'هذا الاسم تابع لنا. اكتب دومينًا تملكه.',

    // While it waits for its records
    'not_registered' => "الدومين \u{2066}:name\u{2069} غير مسجل، أو لم تُضبط سيرفرات أسمائه بعد.",
    'no_record' => "لا يوجد سجل للاسم \u{2066}:name\u{2069} بعد. أضف السجل التالي عند مزود الـ DNS.",
    'other_server' => "الاسم \u{2066}:name\u{2069} يشير إلى سيرفر آخر (\u{2066}:found\u{2069}). غيّر سجله إلى السجل التالي.",
    'old_address_left' => "الاسم \u{2066}:name\u{2069} يشير إلينا وإلى سيرفر آخر معًا (\u{2066}:found\u{2069}). احذف السجل القديم.",
    'old_ipv6_left' => "ما زال للاسم \u{2066}:name\u{2069} سجل AAAA قديم (\u{2066}:found\u{2069})، فيصل جزء من الزوار إلى السيرفر القديم. احذفه.",
    'behind_cloudflare' => "الاسم \u{2066}:name\u{2069} يرد من Cloudflare فلا تظهر وجهته. إن كان السجل لك فاجعله «DNS only».",
    'proof_missing' => "أضف سجل TXT التالي لإثبات أن \u{2066}:name\u{2069} ملكك.",
    'proof_differs' => "سجل TXT الخاص بالاسم \u{2066}:name\u{2069} فيه قيمة أخرى. انسخ القيمة التالية من جديد.",
    'certificate_blocked' => "سجلات CAA الخاصة بالاسم \u{2066}:name\u{2069} تمنعنا من إصدار شهادة الأمان. أضف سجل CAA التالي.",
];
