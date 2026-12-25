using System.IO;
using System.Text;
using KeePassLib;
using KeePassLib.Keys;
using KeePassLib.Security;
using KeePassLib.Serialization;

internal static class MakeDatabase
{
  private static void Main(string[] args)
  {
    var key = new CompositeKey();
    key.AddUserKey(new KcpPassword(args[1]));
    var database = new PwDatabase();
    database.New(IOConnectionInfo.FromPath(Path.GetFullPath(args[0])), key);
    PwGroup group = null;
    foreach (string row in File.ReadAllLines(args[2], Encoding.UTF8))
    {
      string[] part = row.Split('\t');
      if (part.Length == 1) { group = new PwGroup(true, true, row, PwIcon.Folder); database.RootGroup.AddGroup(group, true); continue; }
      var entry = new PwEntry(true, true);
      entry.Strings.Set(PwDefs.TitleField, new ProtectedString(false, part[0]));
      entry.Strings.Set(PwDefs.UserNameField, new ProtectedString(false, part[1]));
      entry.Strings.Set(PwDefs.UrlField, new ProtectedString(false, part[2]));
      entry.Strings.Set(PwDefs.PasswordField, new ProtectedString(true, "masraf-" + part[1]));
      group.AddEntry(entry, true);
    }
    database.Save(null);
    database.Close();
  }
}
