using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Drawing;
using System.Threading;
using System.Windows.Forms;
using KeePass.Plugins;
using KeePass.UI;
using KeePassLib;

namespace KeeDomainExpiry
{
  internal sealed class ExpiryForm : Form
  {
    private const int Soon = 30;
    private readonly ListView m_list = new ListView();
    private readonly Label m_status = new Label();
    private readonly Button m_all = new Button();
    private readonly Button m_none = new Button();
    private readonly Button m_check = new Button();
    private readonly Button m_close = new Button();
    private readonly BackgroundWorker m_worker = new BackgroundWorker { WorkerReportsProgress = true, WorkerSupportsCancellation = true };
    private readonly Dictionary<string, ListViewItem> m_rows = new Dictionary<string, ListViewItem>(StringComparer.Ordinal);
    private readonly RegistryClient m_registry;

    /// <param name="tickAll">True when the reader chose these entries, false for a whole database.</param>
    internal ExpiryForm(IPluginHost host, IEnumerable<PwEntry> entries, bool tickAll, RegistryClient registry)
    {
      m_registry = registry;
      SuspendLayout();
      AutoScaleDimensions = new SizeF(6F, 13F);
      AutoScaleMode = AutoScaleMode.Font;
      Text = Words.Title;
      Name = "KeeDomainExpiryForm";
      ClientSize = new Size(640, 400);
      MinimumSize = new Size(500, 320);
      StartPosition = FormStartPosition.CenterParent;
      MinimizeBox = false;
      ShowInTaskbar = false;
      Icon = host.MainWindow.Icon;
      if (Words.Arabic) { RightToLeft = RightToLeft.Yes; RightToLeftLayout = true; }

      var intro = new Label { Text = Words.Intro, AutoSize = true, Anchor = AnchorStyles.Left | AnchorStyles.Right, Margin = new Padding(3, 0, 3, 8) };

      m_list.Name = "Domains";
      m_list.Dock = DockStyle.Fill;
      m_list.View = View.Details;
      m_list.CheckBoxes = true;
      m_list.FullRowSelect = true;
      m_list.HideSelection = false;
      m_list.RightToLeftLayout = Words.Arabic;
      m_list.Columns.Add(Words.Domain, 200);
      m_list.Columns.Add(Words.Entries, 60);
      m_list.Columns.Add(Words.Expires, 95);
      m_list.Columns.Add(Words.StatusName, 220);
      m_list.ItemChecked += delegate { Buttons(); };

      m_status.AutoSize = true;
      m_status.Anchor = AnchorStyles.Left;
      SetButton(m_all, "All", Words.All);
      SetButton(m_none, "None", Words.None);
      SetButton(m_check, "Check", Words.Check);
      SetButton(m_close, "CloseButton", Words.Close);
      m_all.Click += delegate { Tick(true); };
      m_none.Click += delegate { Tick(false); };
      m_check.Click += delegate { if (m_worker.IsBusy) m_worker.CancelAsync(); else Check(); };
      m_close.DialogResult = DialogResult.Cancel;

      var buttons = new FlowLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = false, Anchor = AnchorStyles.Right, Margin = new Padding(0) };
      buttons.Controls.AddRange(new Control[] { m_all, m_none, m_check, m_close });

      var table = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 3, Padding = new Padding(9) };
      table.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
      table.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
      table.RowStyles.Add(new RowStyle(SizeType.AutoSize));
      table.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
      table.RowStyles.Add(new RowStyle(SizeType.AutoSize));
      table.Controls.Add(intro, 0, 0);
      table.SetColumnSpan(intro, 2);
      table.Controls.Add(m_list, 0, 1);
      table.SetColumnSpan(m_list, 2);
      table.Controls.Add(m_status, 0, 2);
      table.Controls.Add(buttons, 1, 2);
      Controls.Add(table);
      AcceptButton = m_check;
      CancelButton = m_close;

      m_worker.DoWork += Work;
      m_worker.ProgressChanged += OnFound;
      m_worker.RunWorkerCompleted += delegate { if (!IsDisposed) Buttons(); };

      Fill(entries, tickAll);
      ResumeLayout(true);
      Buttons();
    }

    private static void SetButton(Button button, string name, string text)
    {
      button.Name = name;
      button.Text = text;
      button.AutoSize = true;
      button.MinimumSize = new Size(75, 23);
      button.UseVisualStyleBackColor = true;
    }

    protected override void OnLoad(EventArgs e)
    {
      base.OnLoad(e);
      // KeePass closes the windows it knows when it locks the database
      GlobalWindowManager.AddWindow(this);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
      if (m_worker.IsBusy) m_worker.CancelAsync();
      GlobalWindowManager.RemoveWindow(this);
      base.OnFormClosed(e);
    }

    private void Fill(IEnumerable<PwEntry> entries, bool tickAll)
    {
      var counts = new SortedDictionary<string, int>(StringComparer.Ordinal);
      var ticked = new HashSet<string>(StringComparer.Ordinal);
      foreach (PwEntry entry in entries)
      {
        string domain = DomainName.From(entry.Strings.ReadSafe(PwDefs.UrlField));
        if (domain == null) continue;
        int count;
        counts.TryGetValue(domain, out count);
        counts[domain] = count + 1;
        if (tickAll || entry.HasTag("domain")) ticked.Add(domain);
      }

      m_list.BeginUpdate();
      foreach (KeyValuePair<string, int> pair in counts)
      {
        var row = new ListViewItem(new[] { DomainName.Readable(pair.Key), pair.Value.ToString(), string.Empty, string.Empty }) { Tag = pair.Key, Checked = ticked.Contains(pair.Key) };
        m_rows[pair.Key] = row;
        m_list.Items.Add(row);
        Registration known = Results.Of(pair.Key);
        if (known != null) Show(known);
      }
      m_list.EndUpdate();
      if (counts.Count == 0) m_status.Text = Words.Empty;
    }

    private void Tick(bool on)
    {
      m_list.BeginUpdate();
      foreach (ListViewItem row in m_list.Items) row.Checked = on;
      m_list.EndUpdate();
    }

    private void Buttons()
    {
      bool busy = m_worker.IsBusy;
      m_check.Text = busy ? Words.Stop : Words.Check;
      m_check.Enabled = busy || m_list.CheckedItems.Count > 0;
      m_all.Enabled = m_none.Enabled = !busy && m_list.Items.Count > 0;
    }

    private void Check()
    {
      var domains = new List<string>();
      foreach (ListViewItem row in m_list.CheckedItems) domains.Add((string)row.Tag);
      if (domains.Count == 0) return;
      m_status.Text = Words.Progress(0, domains.Count);
      m_worker.RunWorkerAsync(domains);
      Buttons();
    }

    /// <summary>One question at a time, with a pause when the same registry is asked again.</summary>
    private void Work(object sender, DoWorkEventArgs e)
    {
      var domains = (List<string>)e.Argument;
      string last = null;
      for (int i = 0; i < domains.Count; ++i)
      {
        if (m_worker.CancellationPending) { e.Cancel = true; return; }
        string server = RegistryClient.ServerOf(domains[i]);
        if (server != null && server == last) Thread.Sleep(400);
        last = server;
        Registration found = m_registry.Ask(domains[i]);
        m_worker.ReportProgress(i + 1, new object[] { found, domains.Count });
      }
    }

    private void OnFound(object sender, ProgressChangedEventArgs e)
    {
      var state = (object[])e.UserState;
      var found = (Registration)state[0];
      Results.Keep(found);
      if (IsDisposed) return;
      Show(found);
      m_status.Text = Words.Progress(e.ProgressPercentage, (int)state[1]);
    }

    private void Show(Registration found)
    {
      ListViewItem row = m_rows[found.Domain];
      row.SubItems[2].Text = found.State == State.Known ? found.Expires.ToString("yyyy-MM-dd") : string.Empty;
      row.SubItems[3].Text = Words.Status(found, DateTime.Today);
      bool soon = found.State == State.Known && found.DaysLeft(DateTime.Today) <= Soon;
      row.Font = soon ? new Font(m_list.Font, FontStyle.Bold) : m_list.Font;
      row.EnsureVisible();
    }
  }
}
