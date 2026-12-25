using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Web.Script.Serialization;

namespace KeeDomainExpiry
{
  internal enum State
  {
    /// <summary>The registry gave a date.</summary>
    Known,
    /// <summary>Nobody has registered this name.</summary>
    Free,
    /// <summary>The name is registered, and this registry does not publish the date.</summary>
    NoDate,
    /// <summary>This ending has no public service to ask.</summary>
    Closed,
    /// <summary>The registry did not answer this time.</summary>
    Silent
  }

  internal sealed class Registration
  {
    internal string Domain;
    internal State State;
    internal DateTime Expires;

    /// <summary>The same digits in every language: Windows writes Hijri dates for an Arabic program.</summary>
    internal string Day { get { return Expires.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture); } }

    internal int DaysLeft(DateTime today) { return (int)(Expires.Date - today.Date).TotalDays; }
  }

  /// <summary>Asks the registry of a domain's ending, over HTTPS. It sends the bare domain name and nothing else.</summary>
  internal sealed class RegistryClient
  {
    private static readonly Dictionary<string, string> Servers = MakeServers();
    private readonly Func<string, string> m_fetch;

    internal RegistryClient() : this(Fetch) { }

    /// <param name="fetch">Gives the text at an address, or null when there is nothing at it.</param>
    internal RegistryClient(Func<string, string> fetch) { m_fetch = fetch; }

    private static Dictionary<string, string> MakeServers()
    {
      var map = new Dictionary<string, string>(StringComparer.Ordinal);
      foreach (string row in Registries.Rows)
      {
        string[] part = row.Split(' ');
        for (int i = 1; i < part.Length; ++i) map[part[i]] = part[0];
      }
      return map;
    }

    internal static string ServerOf(string domain)
    {
      string server;
      return Servers.TryGetValue(domain.Substring(domain.LastIndexOf('.') + 1), out server) ? server : null;
    }

    internal Registration Ask(string domain)
    {
      var result = new Registration { Domain = domain };
      string server = ServerOf(domain);
      if (server == null) { result.State = State.Closed; return result; }
      try
      {
        string text = m_fetch(server + "domain/" + domain);
        if (text == null) { result.State = State.Free; return result; }
        result.State = Read(text, out result.Expires) ? State.Known : State.NoDate;
      }
      catch (WebException) { result.State = State.Silent; }
      catch (IOException) { result.State = State.Silent; }
      catch (ArgumentException) { result.State = State.Silent; }
      catch (InvalidOperationException) { result.State = State.Silent; }
      return result;
    }

    private static bool Read(string text, out DateTime expires)
    {
      expires = DateTime.MinValue;
      var answer = new JavaScriptSerializer { MaxJsonLength = 4 * 1024 * 1024 }.DeserializeObject(text) as Dictionary<string, object>;
      if (answer == null) throw new ArgumentException("The registry did not answer with an object.");
      object events;
      if (!answer.TryGetValue("events", out events) || !(events is object[])) return false;
      foreach (object item in (object[])events)
      {
        var one = item as Dictionary<string, object>;
        object action, date;
        if (one == null || !one.TryGetValue("eventAction", out action) || !one.TryGetValue("eventDate", out date)) continue;
        if (!"expiration".Equals(action as string, StringComparison.OrdinalIgnoreCase)) continue;
        DateTimeOffset when;
        if (!DateTimeOffset.TryParse(date as string, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out when)) continue;
        expires = when.LocalDateTime;
        return true;
      }
      return false;
    }

    private static string Fetch(string address)
    {
      // Adds TLS 1.2 to whatever Windows allows; older systems leave it out
      ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
      var request = (HttpWebRequest)WebRequest.Create(address);
      request.Accept = "application/rdap+json, application/json";
      request.UserAgent = "KeeDomainExpiry";
      request.Timeout = 15000;
      request.ReadWriteTimeout = 15000;
      try
      {
        using (var answer = (HttpWebResponse)request.GetResponse())
        using (var reader = new StreamReader(answer.GetResponseStream()))
          return reader.ReadToEnd();
      }
      catch (WebException error)
      {
        var answer = error.Response as HttpWebResponse;
        if (answer == null) throw;
        using (answer)
        {
          if (answer.StatusCode == HttpStatusCode.NotFound) return null;
        }
        throw;
      }
    }
  }
}
