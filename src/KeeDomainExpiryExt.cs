using System.Collections.Generic;
using System.Windows.Forms;
using KeePass.Plugins;
using KeePassLib;

namespace KeeDomainExpiry
{
  public sealed class KeeDomainExpiryExt : Plugin
  {
    private IPluginHost m_host;
    private ExpiryColumn m_column;

    public override bool Initialize(IPluginHost host)
    {
      if (host == null) return false;
      m_host = host;
      m_column = new ExpiryColumn();
      host.ColumnProviderPool.Add(m_column);
      return true;
    }

    public override void Terminate()
    {
      if (m_host == null) return;
      m_host.ColumnProviderPool.Remove(m_column);
      Results.Forget();
      m_host = null;
    }

    public override string UpdateUrl
    {
      get { return "https://arabyhost.com/data/keepass-plugin-versions.txt"; }
    }

    public override ToolStripMenuItem GetMenuItem(PluginMenuType t)
    {
      if (m_host == null || (t != PluginMenuType.Main && t != PluginMenuType.Entry)) return null;
      bool chosen = t == PluginMenuType.Entry;
      var item = new ToolStripMenuItem(Words.Menu) { Name = chosen ? "KeeDomainExpiryEntries" : "KeeDomainExpiry" };
      item.Click += delegate { Open(chosen); };
      return item;
    }

    private void Open(bool chosen)
    {
      PwDatabase database = m_host == null ? null : m_host.Database;
      if (database == null || !database.IsOpen) return;
      IEnumerable<PwEntry> entries = chosen ? (IEnumerable<PwEntry>)(m_host.MainWindow.GetSelectedEntries() ?? new PwEntry[0]) : Living(database);
      using (var form = new ExpiryForm(m_host, entries, chosen, new RegistryClient())) form.ShowDialog(m_host.MainWindow);
      m_host.MainWindow.RefreshEntriesList();
    }

    /// <summary>Every entry outside the recycle bin.</summary>
    private static IEnumerable<PwEntry> Living(PwDatabase database)
    {
      PwGroup bin = database.RecycleBinEnabled ? database.RootGroup.FindGroup(database.RecycleBinUuid, true) : null;
      foreach (PwEntry entry in database.RootGroup.GetEntries(true))
        if (bin == null || !entry.IsContainedIn(bin)) yield return entry;
    }
  }
}
