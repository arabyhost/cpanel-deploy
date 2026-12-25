// The parts that need no KeePass: the domain in an address, and what a registry's answer says.
using System;
using System.IO;
using System.Net;
using System.Text;
using KeeDomainExpiry;

internal static class EngineTest
{
  private static readonly StringBuilder Log = new StringBuilder();
  private static int s_bad, s_all;

  private static void Same(string what, object got, object wanted)
  {
    ++s_all;
    bool same = Equals(got, wanted);
    if (!same) ++s_bad;
    if (!same) Log.AppendLine("BAD " + what + ": " + (got ?? "nothing") + ", not " + (wanted ?? "nothing"));
  }

  private static Registration Ask(string domain, Func<string, string> fetch) { return new RegistryClient(fetch).Ask(domain); }

  private static void Main(string[] args)
  {
    foreach (string row in File.ReadAllLines(args[1], Encoding.UTF8))
    {
      if (row.StartsWith("#")) continue;
      string[] part = row.Split('\t');
      Same("'" + part[0] + "'", DomainName.From(part[0]), part[1].Length == 0 ? null : part[1]);
    }
    Same("readable", DomainName.Readable("xn--mgbh0fb.xn--4gbrim"), "\u0645\u062b\u0627\u0644.\u0645\u0648\u0642\u0639");

    string asked = null;
    Registration found = Ask("example.com", address => { asked = address; return "{\"events\":[{\"eventAction\":\"registration\",\"eventDate\":\"1995-08-14T04:00:00Z\"},{\"eventAction\":\"expiration\",\"eventDate\":\"2027-08-13T12:00:00Z\"}]}"; });
    Same("the address asked", asked, "https://rdap.verisign.com/com/v1/domain/example.com");
    Same("a date", found.State, State.Known);
    Same("the day", found.Expires.Date, new DateTime(2027, 8, 13));
    Same("days left", found.DaysLeft(new DateTime(2027, 8, 1, 23, 0, 0)), 12);
    Same("nothing at the address", Ask("example.com", address => null).State, State.Free);
    Same("no expiry in the answer", Ask("example.com", address => "{\"events\":[]}").State, State.NoDate);
    Same("no events in the answer", Ask("example.com", address => "{}").State, State.NoDate);
    Same("a page instead of an answer", Ask("example.com", address => "<html>").State, State.Silent);
    Same("a list instead of an answer", Ask("example.com", address => "[]").State, State.Silent);
    Same("no connection", Ask("example.com", address => { throw new WebException("no"); }).State, State.Silent);
    bool touched = false;
    Same("an ending with no service", Ask("example.eg", address => { touched = true; return null; }).State, State.Closed);
    Same("nobody was asked about it", touched, false);
    foreach (string row in Registries.Rows)
      Same(row.Split(' ')[0], row.StartsWith("https://") && row.Split(' ')[0].EndsWith("/"), true);

    // One real question, about a name kept for examples
    Registration real = new RegistryClient().Ask("example.com");
    Log.AppendLine("example.com: " + real.State + (real.State == State.Known ? " " + real.Expires.ToString("yyyy-MM-dd") : ""));
    Registration none = new RegistryClient().Ask("kee-domain-expiry-test-2026-12-25.com");
    Log.AppendLine("a name nobody has: " + none.State);
    if (real.State != State.Known || none.State != State.Free) { ++s_bad; Log.AppendLine("BAD the real registry"); }

    Log.AppendLine(s_all + " checks, " + s_bad + " wrong");
    File.WriteAllText(args[0], Log.ToString(), new UTF8Encoding(false));
  }
}
