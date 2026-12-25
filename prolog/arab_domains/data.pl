/*  The country extensions of the 22 Arab countries, as IANA and the DNS had them on 22 December 2026.

    Data: https://github.com/arabyhost/arab-country-domains (CC BY 4.0), by ArabyHost.
*/

:- module(arab_domains_data, [country/3, extension/4, registry/2, whois_server/2, rdap_server/2, signed/2]).

%!  country(?Country, ?Name, ?ArabicName)

country(dz, 'Algeria', 'الجزائر').
country(bh, 'Bahrain', 'البحرين').
country(km, 'Comoros', 'جزر القمر').
country(dj, 'Djibouti', 'جيبوتي').
country(eg, 'Egypt', 'مصر').
country(iq, 'Iraq', 'العراق').
country(jo, 'Jordan', 'الأردن').
country(kw, 'Kuwait', 'الكويت').
country(lb, 'Lebanon', 'لبنان').
country(ly, 'Libya', 'ليبيا').
country(mr, 'Mauritania', 'موريتانيا').
country(ma, 'Morocco', 'المغرب').
country(om, 'Oman', 'عُمان').
country(ps, 'Palestine', 'فلسطين').
country(qa, 'Qatar', 'قطر').
country(sa, 'Saudi Arabia', 'السعودية').
country(so, 'Somalia', 'الصومال').
country(sd, 'Sudan', 'السودان').
country(sy, 'Syria', 'سوريا').
country(tn, 'Tunisia', 'تونس').
country(ae, 'United Arab Emirates', 'الإمارات').
country(ye, 'Yemen', 'اليمن').

%!  extension(?Ascii, ?Extension, ?Script, ?Country)

extension('dz', 'dz', latin, dz).
extension('xn--lgbbat1ad8j', 'الجزائر', arabic, dz).
extension('bh', 'bh', latin, bh).
extension('xn--mgbcpq6gpa1a', 'البحرين', arabic, bh).
extension('km', 'km', latin, km).
extension('dj', 'dj', latin, dj).
extension('eg', 'eg', latin, eg).
extension('xn--wgbh1c', 'مصر', arabic, eg).
extension('iq', 'iq', latin, iq).
extension('xn--mgbtx2b', 'عراق', arabic, iq).
extension('jo', 'jo', latin, jo).
extension('xn--mgbayh7gpa', 'الاردن', arabic, jo).
extension('kw', 'kw', latin, kw).
extension('lb', 'lb', latin, lb).
extension('ly', 'ly', latin, ly).
extension('mr', 'mr', latin, mr).
extension('xn--mgbah1a3hjkrd', 'موريتانيا', arabic, mr).
extension('ma', 'ma', latin, ma).
extension('xn--mgbc0a9azcg', 'المغرب', arabic, ma).
extension('om', 'om', latin, om).
extension('xn--mgb9awbf', 'عمان', arabic, om).
extension('ps', 'ps', latin, ps).
extension('xn--ygbi2ammx', 'فلسطين', arabic, ps).
extension('qa', 'qa', latin, qa).
extension('xn--wgbl6a', 'قطر', arabic, qa).
extension('sa', 'sa', latin, sa).
extension('xn--mgberp4a5d4ar', 'السعودية', arabic, sa).
extension('so', 'so', latin, so).
extension('sd', 'sd', latin, sd).
extension('xn--mgbpl2fh', 'سودان', arabic, sd).
extension('sy', 'sy', latin, sy).
extension('xn--ogbpf8fl', 'سورية', arabic, sy).
extension('tn', 'tn', latin, tn).
extension('xn--pgbs0dh', 'تونس', arabic, tn).
extension('ae', 'ae', latin, ae).
extension('xn--mgbaam7a8h', 'امارات', arabic, ae).
extension('ye', 'ye', latin, ye).

%!  registry(?Ascii, ?Organization)

registry('dz', 'CERIST').
registry('xn--lgbbat1ad8j', 'CERIST').
registry('bh', 'Telecommunications Regulatory Authority (TRA)').
registry('xn--mgbcpq6gpa1a', 'Telecommunications Regulatory Authority (TRA)').
registry('km', 'Comores Telecom').
registry('dj', 'Djibouti Telecom S.A').
registry('eg', 'Egyptian Universities Network (EUN), Supreme Council of Universities').
registry('xn--wgbh1c', 'National Telecommunication Regulatory Authority - NTRA').
registry('iq', 'Communications and Media Commission (CMC)').
registry('xn--mgbtx2b', 'Communications and Media Commission (CMC)').
registry('jo', 'Ministry of Digital Economy and Entrepreneurship (MoDEE)').
registry('xn--mgbayh7gpa', 'Ministry of Digital Economy and Entrepreneurship (MoDEE)').
registry('kw', 'Communications and Information Technology Regulatory Authority').
registry('lb', 'Internet Society Lebanon').
registry('ly', 'General Authority of Communications and Informatics (GACI)').
registry('mr', 'Université de Nouakchott Al Aasriya').
registry('xn--mgbah1a3hjkrd', 'Université de Nouakchott Al Aasriya').
registry('ma', 'Agence Nationale de Réglementation des Télécommunications (ANRT)').
registry('xn--mgbc0a9azcg', 'Agence Nationale de Réglementation des Télécommunications (ANRT)').
registry('om', 'Telecommunications Regulatory Authority (TRA)').
registry('xn--mgb9awbf', 'Telecommunications Regulatory Authority (TRA)').
registry('ps', 'Ministry of Telecommunications & Information Technology, Government Computer Center').
registry('xn--ygbi2ammx', 'Ministry of Telecom & Information Technology (MTIT)').
registry('qa', 'Communications Regulatory Authority').
registry('xn--wgbl6a', 'Communications Regulatory Authority').
registry('sa', 'Communications, Space and Technology Commission').
registry('xn--mgberp4a5d4ar', 'Communications, Space and Technology Commission').
registry('so', 'Ministry of Post and Telecommunications').
registry('sd', 'Sudan Internet Society').
registry('xn--mgbpl2fh', 'Sudan Internet Society').
registry('sy', 'National Authority for Information Technology Services (NAITS)').
registry('xn--ogbpf8fl', 'National Authority for Information Technology Services (NAITS)').
registry('tn', 'Agence Tunisienne d\'Internet').
registry('xn--pgbs0dh', 'Agence Tunisienne d\'Internet').
registry('ae', 'Telecommunications and Digital Government Regulatory Authority (TDRA)').
registry('xn--mgbaam7a8h', 'Telecommunications and Digital Government Regulatory Authority (TDRA)').
registry('ye', 'TeleYemen').

%!  whois_server(?Ascii, ?Host)

whois_server('dz', 'whois.nic.dz').
whois_server('xn--lgbbat1ad8j', 'whois.nic.dz').
whois_server('bh', 'whois.bhregistry.bh').
whois_server('xn--mgbcpq6gpa1a', 'whois.bhregistry.bh').
whois_server('iq', 'whois.cmc.iq').
whois_server('xn--mgbtx2b', 'whois.cmc.iq').
whois_server('jo', 'whois.nic.net.jo').
whois_server('lb', 'whois.lbdr.org.lb').
whois_server('ly', 'whois.nic.ly').
whois_server('mr', 'whois.nic.mr').
whois_server('xn--mgbah1a3hjkrd', 'whois.nic.mr').
whois_server('ma', 'whois.registre.ma').
whois_server('om', 'whois.registry.om').
whois_server('xn--mgb9awbf', 'whois.registry.om').
whois_server('xn--ygbi2ammx', 'whois.pnina.ps').
whois_server('qa', 'whois.registry.qa').
whois_server('xn--wgbl6a', 'whois.registry.qa').
whois_server('sa', 'whois.nic.net.sa').
whois_server('xn--mgberp4a5d4ar', 'whois.nic.net.sa').
whois_server('so', 'whois.nic.so').
whois_server('sd', 'whois.nic.sd').
whois_server('sy', 'whois.tld.sy').
whois_server('xn--ogbpf8fl', 'whois.tld.sy').
whois_server('tn', 'whois.ati.tn').
whois_server('xn--pgbs0dh', 'whois.ati.tn').
whois_server('ae', 'whois.aeda.net.ae').
whois_server('xn--mgbaam7a8h', 'whois.aeda.net.ae').
whois_server('ye', 'whois.y.net.ye').

%!  rdap_server(?Ascii, ?Address)

rdap_server('bh', 'https://rdap.bhregistry.bh/rdap/').
rdap_server('xn--mgbcpq6gpa1a', 'https://rdap.bhregistry.bh/rdap/').
rdap_server('lb', 'https://rdap.lbdr.org.lb').
rdap_server('ly', 'https://rdap.nic.ly').
rdap_server('sd', 'https://rdap.nic.sd').
rdap_server('ye', 'https://rdap.y.net.ye/').

%!  signed(?Ascii, ?DNSSEC)

signed('dz', yes).
signed('xn--lgbbat1ad8j', no).
signed('bh', yes).
signed('xn--mgbcpq6gpa1a', yes).
signed('km', no).
signed('dj', yes).
signed('eg', no).
signed('xn--wgbh1c', yes).
signed('iq', no).
signed('xn--mgbtx2b', no).
signed('jo', no).
signed('xn--mgbayh7gpa', yes).
signed('kw', yes).
signed('lb', yes).
signed('ly', yes).
signed('mr', yes).
signed('xn--mgbah1a3hjkrd', yes).
signed('ma', yes).
signed('xn--mgbc0a9azcg', no).
signed('om', no).
signed('xn--mgb9awbf', no).
signed('ps', no).
signed('xn--ygbi2ammx', no).
signed('qa', no).
signed('xn--wgbl6a', no).
signed('sa', yes).
signed('xn--mgberp4a5d4ar', yes).
signed('so', no).
signed('sd', no).
signed('xn--mgbpl2fh', no).
signed('sy', no).
signed('xn--ogbpf8fl', no).
signed('tn', yes).
signed('xn--pgbs0dh', yes).
signed('ae', no).
signed('xn--mgbaam7a8h', no).
signed('ye', no).
