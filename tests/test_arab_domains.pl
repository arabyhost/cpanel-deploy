:- module(test_arab_domains, []).
:- use_module(library(plunit)).
:- use_module(library(lists)).
:- use_module(library(readutil)).
:- use_module(library(arab_domains)).

:- begin_tests(names).

test(ascii, true(A == 'xn--mgbh0fb.com')) :- domain_ascii('مثال.com', A).
test(ascii_country, true(A == 'xn--mgbh0fb.xn--mgberp4a5d4ar')) :- domain_ascii('مثال.السعودية', A).
test(ascii_capitals, true(A == 'example.com')) :- domain_ascii("Example.COM", A).
test(ascii_german, true(A == 'xn--mnchen-3ya.de')) :- domain_ascii('München.de', A).
test(ascii_check) :- domain_ascii('مثال.com', 'XN--MGBH0FB.com').
test(unicode, true(N == 'مثال.com')) :- domain_ascii(N, 'xn--mgbh0fb.com').
test(unicode_none, true(N == 'xn--example-.com')) :- domain_ascii(N, 'xn--example-.com').

test(problem, true(P == sign(' '))) :- domain_problem('my shop.com', P).
test(problem_dot, true(P == no_dot)) :- domain_problem(shop, P).
test(problem_empty, true(P == empty)) :- domain_problem('', P).
test(problem_label, true(P == empty_label)) :- domain_problem('shop..com', P).
test(problem_hyphen, true(P == hyphen('-shop'))) :- domain_problem('-shop.com', P).
test(problem_letters, true(P == no_letters('xn--99999999'))) :- domain_problem('xn--99999999.com', P).
test(problem_long, true(P = long_label(_))) :- length(L, 64), maplist(=(a), L), atomic_list_concat(L, A), atom_concat(A, '.com', N), domain_problem(N, P).
test(problem_number, true(P == ends_with_number)) :- domain_problem('192.0.2.1', P).
test(problem_none, [forall(member(N, ['example.com', 'مثال.السعودية', 'my-shop.co.uk', '1.eg'])), fail]) :- domain_problem(N, _).

test(from, true(N == 'مثال.com')) :- domain_from('https://www.مثال.com/عن-الشركة?a=1', N).
test(from_mail, true(N == 'example.com')) :- domain_from('mailto:Someone@Example.com', N).
test(from_port, true(N == 'example.com')) :- domain_from('example.com:8080/x', N).
test(from_nothing, fail) :- domain_from('hello there', _).

:- end_tests(names).

:- begin_tests(countries).

test(country, true(C == eg)) :- domain_country('shop.com.eg', C).
test(country_arabic, true(C == sa)) :- domain_country('مثال.السعودية', C).
test(country_ascii, true(C == eg)) :- domain_country('XN--MGBH0FB.XN--WGBH1C.', C).
test(country_other, fail) :- domain_country('example.com', _).
test(all, true(N == 22)) :- findall(C, arab_country(C, _, _), Cs), length(Cs, N).
test(extensions, true(N == 37)) :- findall(E, arab_extension(E, _, _, _), Es), length(Es, N).
test(extension, all(A == ['xn--wgbh1c'])) :- arab_extension(_, A, arabic, eg).
test(both_ways, [forall(arab_extension(E, A, _, _)), true(E-A == E2-A2)]) :- domain_ascii(E, A2), domain_ascii(E2, A).
test(info, [nondet]) :- arab_extension_info('مصر', registry(_)).
test(info_whois, true(H == 'whois.nic.dz')) :- once(arab_extension_info(dz, whois(H))).

:- end_tests(countries).

% Random names and links. Their answers come from Python, whose Punycode codec was written apart from this one.
:- begin_tests(cases).

test(cases, true(Wrong == [])) :-
    module_property(test_arab_domains, file(File)),
    file_directory_name(File, Directory),
    directory_file_path(Directory, 'cases.tsv', Cases),
    setup_call_cleanup(open(Cases, read, In, [encoding(utf8)]),
                       wrong(In, 0, Wrong0),
                       close(In)),
    length(Wrong0, Count),
    ( Count =:= 0 -> true ; format(user_error, '~w wrong~n', [Count]), forall(( nth1(I, Wrong0, W), I =< 25 ), format(user_error, '~q~n', [W])) ),
    Wrong = Wrong0.

wrong(In, Count, Wrong) :-
    read_line_to_string(In, Line),
    (   Line == end_of_file
    ->  assertion(Count =:= 7000), Wrong = []
    ;   split_string(Line, "\t", "", [Kind, Text, Want]),
        answer(Kind, Text, Got),
        ( Got == Want -> Wrong = Rest ; Wrong = [wrong(Kind, Text, Want, Got)|Rest] ),
        Count1 is Count+1,
        wrong(In, Count1, Rest)
    ).

answer(Kind, Text, Answer) :-
    (   ask(Kind, Text, Answer0) -> atom_string(Answer0, Answer) ; Answer = "-" ).

ask("ascii", Text, Answer) :- domain_ascii(Text, Answer).
ask("unicode", Text, Answer) :- domain_ascii(Answer, Text).
ask("from", Text, Answer) :- domain_from(Text, Answer).
ask("country", Text, Answer) :- domain_country(Text, C), string_upper(C, Answer).

:- end_tests(cases).
