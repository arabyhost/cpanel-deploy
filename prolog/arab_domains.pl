/*  Domain names in Arabic and every other alphabet, and the extensions of the Arab countries.

    Author:   ArabyHost
    E-mail:   support@arabyhost.com
    WWW:      https://arabyhost.com/en/guides/arabic-script-domains/
    Licence:  MIT
*/

:- module(arab_domains,
          [ domain_ascii/2,         % ?Name, ?Ascii
            domain_problem/2,       % +Name, -Problem
            domain_from/2,          % +Text, -Name
            domain_country/2,       % +Name, -Country
            arab_country/3,         % ?Country, ?Name, ?ArabicName
            arab_extension/4,       % ?Extension, ?Ascii, ?Script, ?Country
            arab_extension_info/2   % +Extension, ?Info
          ]).

:- use_module(library(lists)).
:- use_module(library(apply)).
:- use_module(library(error)).
:- use_module(arab_domains/data).
:- use_module(arab_domains/signs).
:- use_module(arab_domains/punycode).

/** <module> Domain names in Arabic and every other alphabet

`مثال.com` is `xn--mgbh0fb.com` in DNS. These predicates go from one form to the other, find the domain in a link or
an e-mail address, say why a name cannot be one, and know the extensions of the 22 Arab countries.

```
?- domain_ascii('مثال.السعودية', Ascii).
Ascii = 'xn--mgbh0fb.xn--mgberp4a5d4ar'.

?- domain_ascii(Name, 'xn--mgbh0fb.com').
Name = 'مثال.com'.

?- arab_extension(Extension, Ascii, arabic, eg).
Extension = مصر, Ascii = 'xn--wgbh1c'.
```
*/

%!  domain_ascii(+Name, -Ascii) is semidet.
%!  domain_ascii(-Name, +Ascii) is semidet.
%
%   Ascii is the form of Name that DNS and certificates use. Capital letters become small, and signs with more than
%   one form, such as `ＡＢＣ` or the Arabic letters of old documents, become the usual one. A label that begins with
%   `xn--` and stands for no letters is left as it is.

domain_ascii(Name, Ascii) :-
    nonvar(Name),
    !,
    folded(Name, Folded),
    labels(Folded, Labels0),
    maplist(label_ascii, Labels0, Labels),
    atomic_list_concat(Labels, '.', Ascii0),
    (   var(Ascii) -> Ascii = Ascii0 ; downcase_atom(Ascii, Ascii0) ).
domain_ascii(Name, Ascii) :-
    must_be(nonvar, Ascii),
    folded(Ascii, Folded),
    labels(Folded, Labels0),
    maplist(label_unicode, Labels0, Labels),
    atomic_list_concat(Labels, '.', Name).

label_ascii(Label, Label) :- ascii(Label), !.
label_ascii(Label, Ascii) :-
    atom_codes(Label, Codes),
    punycode(Codes, Encoded),
    atom_codes(Rest, Encoded),
    atom_concat('xn--', Rest, Ascii).

label_unicode(Label, Unicode) :-
    atom_concat('xn--', Rest, Label),
    atom_codes(Rest, Encoded),
    unpunycode(Encoded, Codes),
    !,
    atom_codes(Unicode, Codes).
label_unicode(Label, Label).

ascii(Label) :- atom_codes(Label, Codes), \+ ( member(C, Codes), C >= 128 ).

labels(Name, Labels) :- atomic_list_concat(Labels, '.', Name).

% Example.COM -> example.com, ＥＸＡＭＰＬＥ。com -> example.com
folded(Text, Folded) :-
    must_be(nonvar, Text),
    text_to_string(Text, String),
    unicode_nfkc_or_same(String, Normal),
    atom_codes(Normal, Codes0),
    foldl(small, Codes0, Codes, []),
    atom_codes(Atom, Codes),
    downcase_atom(Atom, Folded).

% The full stop of Chinese and Japanese, and the one capital letter whose small form has two characters
small(0x3002, [0'.|Codes], Codes) :- !.
small(0x130, [0'i, 0x307|Codes], Codes) :- !.
small(C, [C|Codes], Codes).

:- if(exists_source(library(unicode))).
:- autoload(library(unicode), [unicode_nfkc/2]).
unicode_nfkc_or_same(Text, Normal) :- unicode_nfkc(Text, Normal).
:- else.
unicode_nfkc_or_same(Text, Text).
:- endif.

%!  domain_problem(+Name, -Problem) is semidet.
%
%   Problem is the first reason why Name can be no domain name. Fails when there is none. One of
%
%     - empty
%     - no_dot
%     - empty_label
%       A dot has nothing on one side.
%     - sign(Char)
%       A space, a slash, an emoji or another sign that no name may hold.
%     - hyphen(Label)
%       It begins or ends with a hyphen.
%     - no_letters(Label)
%       It begins with `xn--` and stands for no letters.
%     - long_label(Label)
%       It is longer than 63 characters in DNS.
%     - long
%       The name is longer than 253 characters in DNS.
%     - ends_with_number
%       As an address such as `192.0.2.1` does.

domain_problem(Name, Problem) :-
    folded(Name, Folded),
    (   Folded == '' -> Problem0 = empty
    ;   labels(Folded, Labels),
        problem(Labels, Folded, Problem0)
    ),
    !,
    Problem = Problem0.

problem([_], _, no_dot).
problem(Labels, _, Problem) :- member(Label, Labels), label_problem(Label, Problem), !.
problem(Labels, _, ends_with_number) :-
    last(Labels, Last),
    atom_codes(Last, Codes),
    \+ ( member(C, Codes), \+ between(0'0, 0'9, C) ).
problem(_, Name, long) :- domain_ascii(Name, Ascii), atom_length(Ascii, Length), Length > 253.

label_problem('', empty_label).
label_problem(Label, sign(Char)) :-
    atom_codes(Label, Codes),
    member(C, Codes),
    not_allowed(C),
    !,
    char_code(Char, C).
label_problem(Label, hyphen(Label)) :- ( sub_atom(Label, 0, 1, _, '-') ; sub_atom(Label, _, 1, 0, '-') ), !.
label_problem(Label, no_letters(Label)) :-
    atom_concat('xn--', Rest, Label),
    atom_codes(Rest, Codes),
    \+ unpunycode(Codes, _).
label_problem(Label, long_label(Label)) :- label_ascii(Label, Ascii), atom_length(Ascii, Length), Length > 63.

not_allowed(C) :- C >= 0'a, C =< 0'z, !, fail.
not_allowed(C) :- sign(First, Last), C >= First, C =< Last, !.

%!  domain_from(+Text, -Name) is semidet.
%
%   Name is the domain in a link, an e-mail address or a name as somebody pasted it, without `www.` Fails when there
%   is no possible name in it.
%
%   ```
%   ?- domain_from('https://www.مثال.com/عن-الشركة?a=1', Name).
%   Name = 'مثال.com'.
%   ```

domain_from(Text, Name) :-
    must_be(nonvar, Text),
    text_to_string(Text, String),
    string_codes(String, Codes0),
    exclude(unseen, Codes0, Codes1),
    append(Blanks, Codes2, Codes1),
    maplist(blank, Blanks),
    \+ ( Codes2 = [B|_], blank(B) ),
    !,
    without_scheme(Codes2, Codes3),
    before(Codes3, end, Codes4),
    after_at(Codes4, Codes5),
    without_port(Codes5, Codes6),
    atom_codes(Host, Codes6),
    folded(Host, Folded),
    trimmed(Folded, Trimmed),
    without_www(Trimmed, Name0),
    \+ domain_problem(Name0, _),
    Name = Name0.

% Marks that turn the direction of the writing, and others with no width
unseen(C) :- memberchk(C, [0x200B, 0x200E, 0x200F, 0x2060, 0xFEFF]), !.
unseen(C) :- C >= 0x202A, C =< 0x202E, !.
unseen(C) :- C >= 0x2066, C =< 0x2069.

blank(C) :- memberchk(C, [0x85, 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000]), !.
blank(C) :- C >= 9, C =< 13, !.
blank(0x20) :- !.
blank(C) :- C >= 0x2000, C =< 0x200A.

% https: and mailto:, but not the port of example.com:8080
without_scheme(Codes, Rest) :-
    append(Scheme, [0':|Rest0], Codes),
    !,
    (   Scheme = [First|_], letter(First), \+ ( member(C, Scheme), \+ scheme_code(C) ), \+ port(Rest0)
    ->  ( append(`//`, Rest, Rest0) -> true ; Rest = Rest0 )
    ;   Rest = Codes
    ).
without_scheme(Codes, Codes).

port(Codes) :-
    ( append(Digits, [0'/|_], Codes) -> true ; Digits = Codes ),
    Digits = [_|_],
    \+ ( member(C, Digits), \+ between(0'0, 0'9, C) ).

letter(C) :- ( between(0'a, 0'z, C) ; between(0'A, 0'Z, C) ), !.

scheme_code(C) :- letter(C), !.
scheme_code(C) :- between(0'0, 0'9, C), !.
scheme_code(C) :- memberchk(C, `+.-`).

before([], _, []).
before([C|Cs], end, Before) :-
    (   ( memberchk(C, `/?#\\`) ; blank(C) ) -> Before = [] ; Before = [C|Rest], before(Cs, end, Rest) ).

after_at(Codes, Rest) :- append(_, [0'@|Rest], Codes), \+ memberchk(0'@, Rest), !.
after_at(Codes, Codes).

without_port(Codes, Host) :-
    append(Host, [0':|Digits], Codes),
    \+ ( member(C, Digits), \+ between(0'0, 0'9, C) ),
    !.
without_port(Codes, Codes).

trimmed(Name0, Name) :- atom_concat('.', Name1, Name0), !, trimmed(Name1, Name).
trimmed(Name0, Name) :- atom_concat(Name1, '.', Name0), !, trimmed(Name1, Name).
trimmed(Name, Name).

without_www(Name0, Name) :- atom_concat('www.', Name, Name0), sub_atom(Name, _, 1, _, '.'), !.
without_www(Name, Name).

%!  domain_country(+Name, -Country) is semidet.
%
%   Country is the Arab country, an ISO 3166 code in small letters, whose extension Name ends with, in either
%   alphabet. Fails for the extensions of all others.

domain_country(Name, Country) :-
    domain_ascii(Name, Ascii),
    trimmed(Ascii, Trimmed),
    labels(Trimmed, Labels),
    Labels = [_,_|_],
    last(Labels, Last),
    extension(Last, _, _, Country0),
    !,
    Country = Country0.

%!  arab_country(?Country, ?Name, ?ArabicName) is nondet.
%
%   The 22 members of the Arab League.

arab_country(Country, Name, ArabicName) :- country(Country, Name, ArabicName).

%!  arab_extension(?Extension, ?Ascii, ?Script, ?Country) is nondet.
%
%   The 37 country extensions of the Arab countries, without their dot. Script is `latin` or `arabic`; Ascii is the
%   form in DNS.

arab_extension(Extension, Ascii, Script, Country) :- extension(Ascii, Extension, Script, Country).

%!  arab_extension_info(+Extension, ?Info) is nondet.
%
%   What IANA's root zone database and the DNS said about Extension, given in either alphabet, on 22 December 2026.
%   Info is one of `registry(Organization)`, `whois(Host)`, `rdap(Address)` and `dnssec(YesOrNo)`. There is no answer
%   for `whois` and `rdap` when IANA lists none.

arab_extension_info(Extension, Info) :-
    must_be(nonvar, Extension),
    domain_ascii(Extension, Ascii),
    extension(Ascii, _, _, _),
    info(Ascii, Info).

info(Ascii, registry(Organization)) :- registry(Ascii, Organization).
info(Ascii, whois(Host)) :- whois_server(Ascii, Host).
info(Ascii, rdap(Address)) :- rdap_server(Ascii, Address).
info(Ascii, dnssec(Signed)) :- signed(Ascii, Signed).
