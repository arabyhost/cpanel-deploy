/*  Punycode, RFC 3492, for one label without xn--. By ArabyHost, MIT License. */

:- module(arab_domains_punycode, [punycode/2, unpunycode/2]).

:- use_module(library(lists)).
:- use_module(library(apply)).

%!  punycode(+Codes, -Encoded) is det.

punycode(Codes, Encoded) :-
    include(basic, Codes, Basic),
    length(Basic, First),
    length(Codes, All),
    (   Basic == [] -> Encoded = Tail ; append(Basic, [0'-|Tail], Encoded) ),
    encode(First, All, Codes, 128, 0, 72, yes, Tail).

encode(All, All, _, _, _, _, _, []) :- !.
encode(Done, All, Codes, N, Delta0, Bias, First, Encoded) :-
    next(Codes, N, Next),
    Delta1 is Delta0 + (Next-N) * (Done+1),
    round(Codes, Next, Delta1, Delta2, Done, Done2, Bias, Bias2, First, First2, Encoded, Rest),
    Delta is Delta2+1,
    N2 is Next+1,
    encode(Done2, All, Codes, N2, Delta, Bias2, First2, Rest).

basic(Code) :- Code < 128.

% The smallest code that is not yet written
next(Codes, N, Next) :-
    include(=<(N), Codes, Left),
    min_list(Left, Next).

round([], _, Delta, Delta, Done, Done, Bias, Bias, First, First, Rest, Rest).
round([C|Cs], N, Delta0, Delta, Done0, Done, Bias0, Bias, First0, First, Encoded, Rest) :-
    (   C < N
    ->  Delta1 is Delta0+1,
        round(Cs, N, Delta1, Delta, Done0, Done, Bias0, Bias, First0, First, Encoded, Rest)
    ;   C =:= N
    ->  number(Delta0, 36, Bias0, Encoded, Encoded1),
        Done1 is Done0+1,
        bias(Delta0, Done1, First0, Bias1),
        round(Cs, N, 0, Delta, Done1, Done, Bias1, Bias, no, First, Encoded1, Rest)
    ;   round(Cs, N, Delta0, Delta, Done0, Done, Bias0, Bias, First0, First, Encoded, Rest)
    ).

number(Q, K, Bias, [Digit|Digits], Rest) :-
    threshold(K, Bias, T),
    (   Q < T
    ->  digit(Q, Digit), Digits = Rest
    ;   D is T + (Q-T) mod (36-T),
        digit(D, Digit),
        Q1 is (Q-T) // (36-T),
        K1 is K+36,
        number(Q1, K1, Bias, Digits, Rest)
    ).

threshold(K, Bias, T) :- T is min(max(K-Bias, 1), 26).

digit(D, Code) :- D < 26, !, Code is 0'a+D.
digit(D, Code) :- Code is 0'0+D-26.

value(Code, D) :- Code >= 0'a, Code =< 0'z, !, D is Code-0'a.
value(Code, D) :- Code >= 0'0, Code =< 0'9, D is Code-0'0+26.

bias(Delta0, Count, First, Bias) :-
    (   First == yes -> Delta1 is Delta0 // 700 ; Delta1 is Delta0 // 2 ),
    Delta is Delta1 + Delta1 // Count,
    bias(Delta, 0, Bias).

bias(Delta, K, Bias) :- Delta > 455, !, Delta1 is Delta // 35, K1 is K+36, bias(Delta1, K1, Bias).
bias(Delta, K, Bias) :- Bias is K + 36*Delta // (Delta+38).

%!  unpunycode(+Encoded, -Codes) is semidet.
%
%   Fails for what is no Punycode, and for what punycode/2 would write in another way.

unpunycode(Encoded, Codes) :-
    (   append(Basic, [0'-|Rest], Encoded), \+ memberchk(0'-, Rest) -> true ; Basic = [], Rest = Encoded ),
    Rest = [_|_],
    decode(Rest, 0, 128, 72, yes, Basic, Codes),
    punycode(Codes, Encoded).

decode([], _, _, _, _, Codes, Codes) :- !.
decode(Encoded, I0, N0, Bias0, First, Codes0, Codes) :-
    delta(Encoded, 36, 1, Bias0, I0, I1, Rest),
    length(Codes0, Length),
    Count is Length+1,
    Delta is I1-I0,
    bias(Delta, Count, First, Bias),
    N is N0 + I1 // Count,
    I is I1 mod Count,
    N =< 0x10FFFF,
    \+ ( N >= 0xD800, N =< 0xDFFF ),
    length(Before, I),
    append(Before, After, Codes0),
    append(Before, [N|After], Codes1),
    I2 is I+1,
    decode(Rest, I2, N, Bias, no, Codes1, Codes).

delta([Code|Encoded], K, Weight, Bias, I0, I, Rest) :-
    value(Code, D),
    I1 is I0 + D*Weight,
    I1 =< 0x7FFFFFFF,
    threshold(K, Bias, T),
    (   D < T
    ->  I = I1, Rest = Encoded
    ;   Weight1 is Weight * (36-T),
        K1 is K+36,
        delta(Encoded, K1, Weight1, Bias, I1, I, Rest)
    ).
