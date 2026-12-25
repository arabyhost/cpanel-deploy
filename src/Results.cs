using System;
using System.Collections.Generic;
using System.Windows.Forms;
using KeePass.UI;
using KeePassLib;

namespace KeeDomainExpiry
{
  /// <summary>What was found since KeePass started. It stays in memory and is never written anywhere.</summary>
  internal static class Results
  {
    private static readonly Dictionary<string, Registration> Known = new Dictionary<string, Registration>(StringComparer.Ordinal);

    internal static void Keep(Registration found) { Known[found.Domain] = found; }
    internal static void Forget() { Known.Clear(); }

    internal static Registration Of(string domain)
    {
      Registration found;
      return domain != null && Known.TryGetValue(domain, out found) ? found : null;
    }
  }

  /// <summary>The column "Domain expires" in the entry list. It shows what the last check found and asks nobody.</summary>
  internal sealed class ExpiryColumn : ColumnProvider
  {
    public override string[] ColumnNames { get { return new[] { Words.Column }; } }
    public override HorizontalAlignment TextAlign { get { return HorizontalAlignment.Left; } }

    public override string GetCellData(string strColumnName, PwEntry pe)
    {
      if (strColumnName != Words.Column || pe == null) return string.Empty;
      Registration found = Results.Of(DomainName.From(pe.Strings.ReadSafe(PwDefs.UrlField)));
      return found == null ? string.Empty : found.State == State.Known ? found.Expires.ToString("yyyy-MM-dd") : Words.Status(found, DateTime.Today);
    }
  }
}
