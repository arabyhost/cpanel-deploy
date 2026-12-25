using System;
using System.Collections.Generic;
using System.Globalization;

namespace KeeDomainExpiry
{
  /// <summary>The registered domain in an address: example.com for https://shop.example.com/login.</summary>
  internal static class DomainName
  {
    // Under many country endings a name is registered one level lower: example.co.uk, example.com.eg
    private static readonly HashSet<string> SecondLevels = new HashSet<string>(StringComparer.Ordinal)
    {
      "ac", "co", "com", "edu", "go", "gob", "gouv", "gov", "gv", "id", "in", "info", "ltd", "me", "mil", "net", "ne", "nom", "or", "org", "plc", "sch", "school", "web"
    };

    // KeePass also keeps cmd://, file:// and mailto: in this field, and they name no website
    private static readonly HashSet<string> Schemes = new HashSet<string>(StringComparer.Ordinal) { "http", "https", "ftp", "ftps", "sftp", "ssh", "rdp" };

    /// <summary>Null when the address holds no domain: an IP address, a machine on the local network, a file.</summary>
    internal static string From(string address)
    {
      string text = (address ?? string.Empty).Trim();
      if (text.Length == 0 || text.IndexOf(' ') >= 0) return null;
      if (text.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase)) return null;
      if (text.IndexOf("://", StringComparison.Ordinal) < 0) text = "http://" + text;

      Uri uri;
      if (!Uri.TryCreate(text, UriKind.Absolute, out uri) || !Schemes.Contains(uri.Scheme) || uri.HostNameType != UriHostNameType.Dns) return null;

      string host;
      try { host = new IdnMapping().GetAscii(uri.Host.TrimEnd('.').ToLowerInvariant()); }
      catch (ArgumentException) { return null; }

      string[] labels = host.Split('.');
      if (labels.Length < 2) return null;
      string ending = labels[labels.Length - 1];
      if (ending.Length < 2 || char.IsDigit(ending[0])) return null;

      int keep = labels.Length > 2 && ending.Length == 2 && SecondLevels.Contains(labels[labels.Length - 2]) ? 3 : 2;
      return string.Join(".", labels, labels.Length - keep, keep);
    }

    /// <summary>xn--… as its owner writes it.</summary>
    internal static string Readable(string domain)
    {
      try { return new IdnMapping().GetUnicode(domain); }
      catch (ArgumentException) { return domain; }
    }
  }
}
