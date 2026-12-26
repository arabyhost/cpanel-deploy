<?php

// The marks around {…} keep Latin names in their own direction inside an Arabic sentence.
return [
    'This is not a domain name. Use letters, digits and hyphens, such as shop.example.com.' => "هذا ليس اسم دومين. استخدم حروفًا وأرقامًا وشرطات مثل \u{2066}shop.example.com\u{2069}.",
    'This is a server address. Type a domain name, such as shop.example.com.' => "هذا عنوان سيرفر. اكتب اسم دومين مثل \u{2066}shop.example.com\u{2069}.",
    'The name has no ending. Type it in full, such as shop.example.com.' => "الاسم بلا امتداد. اكتبه كاملًا مثل \u{2066}shop.example.com\u{2069}.",
    'This name works only inside a private network.' => 'هذا الاسم يعمل داخل الشبكات الخاصة فقط.',
    'This name belongs to us. Type a domain of your own.' => 'هذا الاسم تابع لنا. اكتب دومينًا تملكه.',
    '{name} leads to another server ({found}). Change its record to: {record}' => "الاسم \u{2066}{name}\u{2069} يشير إلى سيرفر آخر (\u{2066}{found}\u{2069}). غيّر سجله إلى: \u{2066}{record}\u{2069}",
    '{name} has no address yet. Add this record at your DNS provider: {record}' => "لا يوجد عنوان للاسم \u{2066}{name}\u{2069} بعد. أضف هذا السجل عند مزود الـ DNS: \u{2066}{record}\u{2069}",
    '{name} leads to us and to another server at once ({found}). Delete the old record.' => "الاسم \u{2066}{name}\u{2069} يشير إلينا وإلى سيرفر آخر معًا (\u{2066}{found}\u{2069}). احذف السجل القديم.",
    'The DNS did not answer. Try again in a minute.' => 'لم يرد نظام DNS. حاول مرة أخرى بعد دقيقة.',
];
