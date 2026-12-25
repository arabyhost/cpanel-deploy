// A second plugin, for the tests only: it opens the window inside KeePass, checks three domains and writes what it saw.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text;
using System.Windows.Forms;
using KeePass.Plugins;
using KeePassLib;

[assembly: System.Reflection.AssemblyTitle("Probe")]
[assembly: System.Reflection.AssemblyProduct("KeePass Plugin")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]

namespace Probe
{
  public sealed class ProbeExt : Plugin
  {
    private readonly string m_folder = Environment.GetEnvironmentVariable("PROBE_OUT");
    private readonly StringBuilder m_log = new StringBuilder();
    private readonly Timer m_timer = new Timer();
    private IPluginHost m_host;
    private int m_step, m_waited;

    public override bool Initialize(IPluginHost host)
    {
      m_host = host;
      m_timer.Interval = 1000;
      m_timer.Tick += delegate { try { Next(); } catch (Exception e) { Say("BAD " + e); End(); } };
      m_timer.Start();
      return true;
    }

    private void Say(string line) { m_log.AppendLine(line); File.WriteAllText(Path.Combine(m_folder, "probe.txt"), m_log.ToString(), new UTF8Encoding(false)); }
    private void Check(string what, bool good) { Say((good ? "ok  " : "BAD ") + what); }
    private Form Window { get { return Application.OpenForms.Cast<Form>().FirstOrDefault(f => f.Name == "KeeDomainExpiryForm"); } }
    private Control Part(string name) { return Window.Controls.Find(name, true)[0]; }
    private void Press(string name) { Window.BeginInvoke(new MethodInvoker(((Button)Part(name)).PerformClick)); }
    private string Row(ListViewItem row) { return string.Join(" | ", row.SubItems.Cast<ListViewItem.ListViewSubItem>().Select(s => s.Text)); }

    private void Photo(Form form, string name)
    {
      using (var picture = new Bitmap(form.Width, form.Height))
      {
        form.DrawToBitmap(picture, new Rectangle(0, 0, form.Width, form.Height));
        picture.Save(Path.Combine(m_folder, name + ".png"));
      }
    }

    private static IEnumerable<ToolStripMenuItem> All(ToolStripItemCollection items)
    {
      foreach (ToolStripMenuItem item in items.OfType<ToolStripMenuItem>())
      {
        yield return item;
        foreach (ToolStripMenuItem below in All(item.DropDownItems)) yield return below;
      }
    }

    private void Next()
    {
      if (m_step == 0)
      {
        if (!m_host.Database.IsOpen) { if (++m_waited > 30) { Say("BAD the database did not open"); End(); } return; }
        ToolStripMenuItem menu = All(m_host.MainWindow.MainMenu.Items).First(i => i.Name == "KeeDomainExpiry");
        m_host.MainWindow.BeginInvoke(new MethodInvoker(menu.PerformClick));
        m_step = 1;
        return;
      }
      if (m_step == 1)
      {
        var list = (ListView)Part("Domains");
        foreach (ListViewItem row in list.Items) Say("    " + Row(row) + (row.Checked ? " | ticked" : ""));
        Check("four domains", list.Items.Count == 4);
        Check("example.com counts two entries", list.Items[0].SubItems[1].Text == "2");
        Check("nothing is ticked, so nobody is asked", list.CheckedItems.Count == 0 && !Part("Check").Enabled);
        Photo(Window, "before");
        Press("All");
        m_step = 2;
        return;
      }
      if (m_step == 2)
      {
        Check("every domain is ticked", ((ListView)Part("Domains")).CheckedItems.Count == 4);
        Press("Check");
        m_waited = 0;
        m_step = 3;
        return;
      }
      if (m_step == 3)
      {
        var list = (ListView)Part("Domains");
        if (list.Items.Cast<ListViewItem>().Any(r => r.SubItems[3].Text.Length == 0) && ++m_waited < 70) return;
        foreach (ListViewItem row in list.Items) Say("    " + Row(row));
        Check("example.com has a date", list.Items[0].SubItems[2].Text.StartsWith("20"));
        Check("an Egyptian name has no public registry", list.Items[1].SubItems[2].Text.Length == 0 && list.Items[1].SubItems[3].Text.Length > 0);
        Photo(Window, "after");
        Press("CloseButton");
        m_step = 4;
        return;
      }
      if (m_step == 4)
      {
        Check("the window is closed", Window == null);
        Check("the column is on offer", m_host.ColumnProviderPool.GetColumnNames().Length == 1);
        string column = m_host.ColumnProviderPool.GetColumnNames()[0];
        PwEntry shop = m_host.Database.RootGroup.GetEntries(true).First(e => e.Strings.ReadSafe(PwDefs.TitleField) == "Shop");
        PwEntry router = m_host.Database.RootGroup.GetEntries(true).First(e => e.Strings.ReadSafe(PwDefs.TitleField) == "Router");
        Check("the column shows " + m_host.ColumnProviderPool.GetCellData(column, shop), m_host.ColumnProviderPool.GetCellData(column, shop).StartsWith("20"));
        Check("nothing for the router", m_host.ColumnProviderPool.GetCellData(column, router).Length == 0);
        Check("the database did not change", !m_host.Database.Modified);
        End();
      }
    }

    private void End()
    {
      m_timer.Stop();
      Say("end");
      Environment.Exit(0);
    }
  }
}
