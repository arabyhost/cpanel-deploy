using System;
using KeePass;

namespace KeeDomainExpiry
{
  /// <summary>The words on screen, in the language KeePass itself is set to.</summary>
  internal static class Words
  {
    internal static bool Arabic
    {
      get { return Program.Translation != null && Program.Translation.Properties.Iso6391Code == "ar"; }
    }

    private static string Pick(string en, string ar) { return Arabic ? ar : en; }

    internal static string Menu { get { return Pick("Kee Domain Expiry...", "\u0645\u0648\u0627\u0639\u064a\u062f \u0627\u0646\u062a\u0647\u0627\u0621 \u0627\u0644\u062f\u0648\u0645\u064a\u0646\u0627\u062a..."); } }
    internal static string Title { get { return Pick("Domain expiry dates", "\u0645\u0648\u0627\u0639\u064a\u062f \u0627\u0646\u062a\u0647\u0627\u0621 \u0627\u0644\u062f\u0648\u0645\u064a\u0646\u0627\u062a"); } }
    internal static string Column { get { return Pick("Domain expires", "\u0627\u0646\u062a\u0647\u0627\u0621 \u0627\u0644\u062f\u0648\u0645\u064a\u0646"); } }
    internal static string Intro { get { return Pick("Tick the domains to check. Each name goes to the registry of its own ending over HTTPS, and nothing else leaves KeePass. Entries with the tag \"domain\" are ticked for you.", "\u062d\u062f\u062f \u0627\u0644\u062f\u0648\u0645\u064a\u0646\u0627\u062a \u0627\u0644\u062a\u064a \u062a\u0631\u064a\u062f \u0641\u062d\u0635\u0647\u0627. \u064a\u064f\u0631\u0633\u0644 \u0627\u0633\u0645 \u0627\u0644\u062f\u0648\u0645\u064a\u0646 \u0648\u062d\u062f\u0647 \u0625\u0644\u0649 \u0633\u062c\u0644 \u0627\u0645\u062a\u062f\u0627\u062f\u0647 \u0639\u0628\u0631 HTTPS\u060c \u0648\u0644\u0627 \u064a\u062e\u0631\u062c \u0645\u0646 KeePass \u0623\u064a \u0634\u064a\u0621 \u0622\u062e\u0631. \u0627\u0644\u0633\u062c\u0644\u0627\u062a \u0627\u0644\u062a\u064a \u062a\u062d\u0645\u0644 \u0627\u0644\u0648\u0633\u0645 \"domain\" \u0645\u062d\u062f\u062f\u0629 \u0645\u0633\u0628\u0642\u064b\u0627."); } }
    internal static string Domain { get { return Pick("Domain", "\u0627\u0644\u062f\u0648\u0645\u064a\u0646"); } }
    internal static string Entries { get { return Pick("Entries", "\u0627\u0644\u0633\u062c\u0644\u0627\u062a"); } }
    internal static string Expires { get { return Pick("Expires", "\u064a\u0646\u062a\u0647\u064a \u0641\u064a"); } }
    internal static string StatusName { get { return Pick("Status", "\u0627\u0644\u062d\u0627\u0644\u0629"); } }
    internal static string All { get { return Pick("Tick &all", "\u062d\u062f\u062f \u0627\u0644\u0643\u0644"); } }
    internal static string None { get { return Pick("Tick &none", "\u0623\u0644\u063a\u0650 \u0627\u0644\u062a\u062d\u062f\u064a\u062f"); } }
    internal static string Check { get { return Pick("&Check", "\u0627\u0641\u062d\u0635"); } }
    internal static string Stop { get { return Pick("&Stop", "\u0623\u0648\u0642\u0641"); } }
    internal static string Close { get { return Pick("Close", "\u0625\u063a\u0644\u0627\u0642"); } }
    internal static string Empty { get { return Pick("There is no entry with a web address here.", "\u0644\u0627 \u064a\u0648\u062c\u062f \u0647\u0646\u0627 \u0633\u062c\u0644 \u0641\u064a\u0647 \u0639\u0646\u0648\u0627\u0646 \u0645\u0648\u0642\u0639."); } }
    internal static string Free { get { return Pick("Not registered", "\u063a\u064a\u0631 \u0645\u0633\u062c\u0644"); } }
    internal static string NoDate { get { return Pick("The registry gives no date", "\u0627\u0644\u0633\u062c\u0644 \u0644\u0627 \u064a\u0646\u0634\u0631 \u0627\u0644\u062a\u0627\u0631\u064a\u062e"); } }
    internal static string Closed { get { return Pick("No public registry service", "\u0644\u0627 \u062a\u0648\u062c\u062f \u062e\u062f\u0645\u0629 \u0639\u0627\u0645\u0629 \u0644\u0647\u0630\u0627 \u0627\u0644\u0627\u0645\u062a\u062f\u0627\u062f"); } }
    internal static string Silent { get { return Pick("No answer, try again", "\u0644\u0627 \u062a\u0648\u062c\u062f \u0625\u062c\u0627\u0628\u0629\u060c \u062d\u0627\u0648\u0644 \u0644\u0627\u062d\u0642\u064b\u0627"); } }
    internal static string Today { get { return Pick("Expires today", "\u064a\u0646\u062a\u0647\u064a \u0627\u0644\u064a\u0648\u0645"); } }
    internal static string Expired { get { return Pick("Expired", "\u0627\u0646\u062a\u0647\u0649"); } }

    internal static string Status(Registration found, DateTime today)
    {
      switch (found.State)
      {
        case State.Free: return Free;
        case State.NoDate: return NoDate;
        case State.Closed: return Closed;
        case State.Silent: return Silent;
      }
      int days = found.DaysLeft(today);
      if (days < 0) return Expired;
      return days == 0 ? Today : Pick("Days left: ", "\u0627\u0644\u0623\u064a\u0627\u0645 \u0627\u0644\u0645\u062a\u0628\u0642\u064a\u0629: ") + days.ToString();
    }

    internal static string Progress(int done, int all)
    {
      return Pick("Checked ", "\u062a\u0645 \u0641\u062d\u0635 ") + done.ToString() + " / " + all.ToString();
    }
  }
}
