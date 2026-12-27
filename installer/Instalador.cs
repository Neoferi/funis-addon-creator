// Instalador, desinstalador y actualizador de Funis Addon Creator.
//
// Se compila con el csc.exe que trae Windows (C# 5), sin descargar nada. Con el recurso «programa.zip» es
// el instalador; sin él es «Mantenimiento.exe», que viaja con el programa para actualizar y desinstalar.
//
// Reglas:
//  - No pide permisos de administrador: instala solo para el usuario actual.
//  - Nunca toca la carpeta «data»: ajustes, claves y copias del usuario.
//  - Cambia los archivos moviéndolos: si algo falla a mitad, vuelve a poner los anteriores.
//
// Opciones: /S sin ventanas · /D=carpeta · /noreg sin accesos directos ni registro · /log=archivo
//           /uninstall · /update /pid=N /ok=archivo
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Instalador
{
    const string App = "Funis Addon Creator", Exe = App + ".exe", Maint = "Mantenimiento.exe", List = "archivos.txt", Old = ".anterior", New = ".nuevo", Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\FunisAddonCreator";
    static readonly bool Es = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "es";
    static string T(string es, string en) { return Es ? es : en; }
    static string log;
    static void Log(string s) { if (log != null) File.AppendAllText(log, s + Environment.NewLine, Encoding.UTF8); }

    [STAThread]
    static int Main(string[] args)
    {
        string dir = null, pid = null, ok = null; bool silent = false, reg = true, un = false, up = false;
        foreach (string a in args)
        {
            string l = a.ToLowerInvariant();
            if (l == "/s") silent = true; else if (l == "/noreg") reg = false; else if (l == "/uninstall") un = true; else if (l == "/update") up = true;
            else if (l.StartsWith("/d=")) dir = a.Substring(3).Trim('"'); else if (l.StartsWith("/pid=")) pid = a.Substring(5); else if (l.StartsWith("/ok=")) ok = a.Substring(4).Trim('"'); else if (l.StartsWith("/log=")) log = a.Substring(5).Trim('"');
        }
        Application.EnableVisualStyles();
        try
        {
            if (up) return Update(Full(dir), int.Parse(pid), ok);
            bool full = Assembly.GetExecutingAssembly().GetManifestResourceInfo("programa.zip") != null;
            if (un || !full) return Uninstall(Full(dir ?? AppDomain.CurrentDomain.BaseDirectory), silent, reg);
            dir = dir ?? Installed() ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", App);
            if (silent) { Install(Full(dir), reg, delegate { }); return 0; }
            using (Window w = new Window(Full(dir), reg)) Application.Run(w);
            return Window.Done ? 0 : 2;
        }
        catch (Exception e)
        {
            Log("ERROR " + e.Message);
            if (!silent && !up) MessageBox.Show(e.Message, App, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    static string Full(string d) { return Path.GetFullPath(d).TrimEnd('\\'); }
    static string Installed() { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Key)) { string d = k == null ? null : k.GetValue("InstallLocation") as string; return d != null && File.Exists(Path.Combine(d, Exe)) ? d : null; } }

    // ---------- Cambio de archivos ----------
    static bool Mine(string name) { return !name.Equals("data", StringComparison.OrdinalIgnoreCase) && !name.Equals(Old, StringComparison.OrdinalIgnoreCase) && !name.Equals(New, StringComparison.OrdinalIgnoreCase) && name.IndexOfAny(Path.GetInvalidFileNameChars()) < 0 && name != "." && name != ".."; }
    static bool Exists(string p) { return File.Exists(p) || Directory.Exists(p); }
    /// <summary>Un antivirus puede retener un archivo recién escrito un momento: se reintenta unos segundos.</summary>
    static void Retry(Action f) { for (int i = 0; ; i++) try { f(); return; } catch (Exception e) { if (!(e is IOException || e is UnauthorizedAccessException) || i > 12) throw; Thread.Sleep(80 * (i + 1)); } }
    static void Move(string a, string b) { Retry(delegate { if (Directory.Exists(a)) Directory.Move(a, b); else File.Move(a, b); }); }
    static void Delete(string p) { Retry(delegate { if (Directory.Exists(p)) { foreach (string f in Directory.GetFiles(p, "*", SearchOption.AllDirectories)) File.SetAttributes(f, FileAttributes.Normal); Directory.Delete(p, true); } else if (File.Exists(p)) { File.SetAttributes(p, FileAttributes.Normal); File.Delete(p); } }); }
    static void TryDelete(string p) { try { Delete(p); } catch (Exception e) { Log("sin borrar " + p + ": " + e.Message); } }
    static List<string> Names(string list) { return File.Exists(list) ? File.ReadAllLines(list, Encoding.UTF8).Select(x => x.Trim()).Where(x => x.Length > 0 && Mine(x)).ToList() : new List<string>(); }

    /// <summary>Vuelve a poner lo que había en «.anterior». Sirve también si un cambio se cortó.</summary>
    static void Restore(string dir)
    {
        string old = Path.Combine(dir, Old);
        if (!Directory.Exists(old)) return;
        HashSet<string> had = new HashSet<string>(Directory.GetFileSystemEntries(old).Select(Path.GetFileName), StringComparer.OrdinalIgnoreCase);
        // Lo que trajo la versión nueva y no estaba antes se retira
        if (had.Contains(List)) foreach (string n in Names(Path.Combine(dir, List))) if (!had.Contains(n)) TryDelete(Path.Combine(dir, n));
        foreach (string n in had) { string to = Path.Combine(dir, n); if (Exists(to)) Delete(to); Move(Path.Combine(old, n), to); }
        TryDelete(old);
        Log("restaurado");
    }
    /// <summary>Pone lo que hay en «.nuevo». Lo anterior queda en «.anterior» hasta que se confirme.</summary>
    static void Swap(string dir)
    {
        string src = Path.Combine(dir, New), old = Path.Combine(dir, Old);
        List<string> next = Directory.GetFileSystemEntries(src).Select(Path.GetFileName).Where(Mine).ToList();
        if (!next.Contains(Exe) || !next.Contains(List)) throw new Exception(T("La versión nueva está incompleta.", "The new version is incomplete."));
        Directory.CreateDirectory(old);
        try
        {
            foreach (string n in next.Union(Names(Path.Combine(dir, List)), StringComparer.OrdinalIgnoreCase)) if (Exists(Path.Combine(dir, n))) Move(Path.Combine(dir, n), Path.Combine(old, n));
            foreach (string n in next) Move(Path.Combine(src, n), Path.Combine(dir, n));
        }
        catch { Restore(dir); throw; }
        TryDelete(src);
    }

    // ---------- Instalar ----------
    internal static void Install(string dir, bool reg, Action<int> progress)
    {
        string exe = Path.Combine(dir, Exe), src = Path.Combine(dir, New);
        if (Directory.Exists(dir) && !File.Exists(exe) && !Directory.Exists(Path.Combine(dir, Old)) && Directory.GetFileSystemEntries(dir).Any(x => Mine(Path.GetFileName(x)))) throw new Exception(T("Esa carpeta ya tiene otras cosas. Elige una vacía o la del programa.", "That folder already contains other things. Choose an empty one or the program's own."));
        Directory.CreateDirectory(dir);
        Restore(dir); // una instalación anterior que se cortó
        if (File.Exists(exe)) try { using (File.Open(exe, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { } } catch (IOException) { throw new Exception(T("Cierra Funis Addon Creator antes de continuar.", "Close Funis Addon Creator before continuing.")); }
        if (Directory.Exists(src)) Delete(src);
        try
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("programa.zip")) using (ZipArchive z = new ZipArchive(s, ZipArchiveMode.Read))
            {
                long total = z.Entries.Sum(e => e.Length), done = 0;
                string root = src + "\\";
                foreach (ZipArchiveEntry e in z.Entries)
                {
                    string to = Path.GetFullPath(Path.Combine(root, e.FullName));
                    if (!to.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new Exception("ZIP");
                    if (e.FullName.EndsWith("/")) { Directory.CreateDirectory(to); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(to));
                    e.ExtractToFile(to);
                    done += e.Length; progress(total == 0 ? 100 : (int)(done * 100 / total));
                }
            }
            Swap(dir);
        }
        catch { TryDelete(src); throw; }
        TryDelete(Path.Combine(dir, Old));
        if (reg) Register(dir);
        Log("instalado");
    }

    static string Link(Environment.SpecialFolder f) { return Path.Combine(Environment.GetFolderPath(f), App + ".lnk"); }
    static void Register(string dir)
    {
        string exe = Path.Combine(dir, Exe), maint = "\"" + Path.Combine(dir, Maint) + "\" /uninstall";
        Type t = Type.GetTypeFromProgID("WScript.Shell");
        object shell = Activator.CreateInstance(t), link = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { Link(Environment.SpecialFolder.Programs) });
        Type lt = link.GetType();
        lt.InvokeMember("TargetPath", BindingFlags.SetProperty, null, link, new object[] { exe });
        lt.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, link, new object[] { dir });
        lt.InvokeMember("Save", BindingFlags.InvokeMethod, null, link, null);
        using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Key))
        {
            k.SetValue("DisplayName", App); k.SetValue("DisplayVersion", FileVersionInfo.GetVersionInfo(exe).ProductVersion ?? ""); k.SetValue("Publisher", "Funis"); k.SetValue("DisplayIcon", exe); k.SetValue("InstallLocation", dir);
            k.SetValue("UninstallString", maint); k.SetValue("QuietUninstallString", maint + " /S"); k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1);
            k.SetValue("EstimatedSize", (int)(new DirectoryInfo(dir).GetFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) / 1024));
        }
    }

    // ---------- Desinstalar ----------
    static int Uninstall(string dir, bool silent, bool reg)
    {
        List<string> names = Names(Path.Combine(dir, List));
        if (!names.Contains(Exe)) throw new Exception(T("Aquí no está instalado Funis Addon Creator.", "Funis Addon Creator is not installed here."));
        // Un programa abierto no puede borrarse a sí mismo: sigue desde una copia temporal.
        // Se mira también el nombre: la ruta puede venir corta (C:\Users\NOMBRE~1) y no parecerse a la carpeta
        string me = Application.ExecutablePath;
        if (Path.GetFileName(me).Equals(Maint, StringComparison.OrdinalIgnoreCase) || me.StartsWith(dir + "\\", StringComparison.OrdinalIgnoreCase))
        {
            string copy = Path.Combine(Path.GetTempPath(), "funis-desinstalar-" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".exe");
            File.Copy(me, copy);
            Process p = Process.Start(new ProcessStartInfo(copy, "/uninstall \"/D=" + dir + "\"" + (silent ? " /S" : "") + (reg ? "" : " /noreg") + (log == null ? "" : " \"/log=" + log + "\"")) { UseShellExecute = false, WorkingDirectory = Path.GetTempPath() });
            return p == null ? 1 : 0;
        }
        if (!silent && MessageBox.Show(T("¿Quitar Funis Addon Creator? Tus addons, ajustes y copias no se borran.", "Remove Funis Addon Creator? Your add-ons, settings and backups are not deleted."), App, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 2;
        Thread.Sleep(300);
        string exe = Path.Combine(dir, Exe);
        if (File.Exists(exe)) try { Retry(delegate { using (File.Open(exe, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { } }); } catch (IOException) { throw new Exception(T("Cierra Funis Addon Creator antes de continuar.", "Close Funis Addon Creator before continuing.")); }
        foreach (string n in names) if (n != List) Delete(Path.Combine(dir, n));
        Delete(Path.Combine(dir, List));
        TryDelete(Path.Combine(dir, Old)); TryDelete(Path.Combine(dir, New));
        bool left = Directory.GetFileSystemEntries(dir).Length > 0;
        if (!left) Directory.Delete(dir);
        if (reg) { TryDelete(Link(Environment.SpecialFolder.Programs)); Registry.CurrentUser.DeleteSubKeyTree(Key, false); }
        Log("desinstalado");
        if (!silent) MessageBox.Show(left ? T("Listo. Tus ajustes y copias siguen en:\n", "Done. Your settings and backups are still in:\n") + dir : T("Listo.", "Done."), App);
        return 0;
    }

    // ---------- Actualizar ----------
    /// <summary>El programa ya dejó la versión nueva comprobada en «.nuevo» y se está cerrando.</summary>
    static int Update(string dir, int pid, string ok)
    {
        try { using (Process p = Process.GetProcessById(pid)) if (!p.WaitForExit(60000)) throw new Exception("El programa no se cerró"); } catch (ArgumentException) { /* ya estaba cerrado */ }
        string exe = Path.Combine(dir, Exe);
        Thread.Sleep(400);
        try { Swap(dir); } catch (Exception e) { Log("ERROR " + e.Message); TryDelete(Path.Combine(dir, New)); Process.Start(Start(exe, "--actualizacion-fallida")); return 1; }
        File.WriteAllText(ok, "");
        // La versión nueva borra este archivo cuando su ventana está lista
        using (Process p = Process.Start(Start(exe, "--actualizado")))
        {
            for (int i = 0; i < 360; i++) { if (!File.Exists(ok)) { TryDelete(Path.Combine(dir, Old)); Log("actualizado"); return 0; } if (p.HasExited) break; Thread.Sleep(250); }
            if (!p.HasExited) { p.Kill(); p.WaitForExit(10000); }
        }
        Thread.Sleep(600);
        Restore(dir);
        TryDelete(ok);
        Process.Start(Start(exe, "--actualizacion-fallida"));
        return 1;
    }
    static ProcessStartInfo Start(string exe, string arg) { return new ProcessStartInfo(exe, arg) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(exe) }; }

    // ---------- Ventana ----------
    sealed class Window : Form
    {
        internal static bool Done;
        readonly TextBox box = new TextBox(); readonly ProgressBar bar = new ProgressBar(); readonly Button go = new Button(), pick = new Button(); readonly Label text = new Label();
        bool busy;
        internal Window(string dir, bool reg)
        {
            Text = App; Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath); Font = System.Drawing.SystemFonts.MessageBoxFont; AutoScaleMode = AutoScaleMode.Font; ClientSize = new System.Drawing.Size(520, 190); FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
            text.SetBounds(18, 18, 484, 44); text.Text = T("Se instalará solo para ti, sin permisos de administrador. Si ya lo tienes, se actualiza y conserva tus ajustes.", "It will be installed just for you, without administrator rights. If you already have it, it is updated and keeps your settings.");
            box.SetBounds(18, 72, 380, 24); box.Text = dir; box.AccessibleName = T("Carpeta", "Folder"); pick.SetBounds(406, 70, 96, 28); pick.Text = T("Cambiar…", "Change…");
            bar.SetBounds(18, 110, 484, 14); bar.Visible = false; go.SetBounds(406, 144, 96, 30); go.Text = T("Instalar", "Install"); AcceptButton = go;
            Controls.AddRange(new Control[] { text, box, pick, bar, go });
            pick.Click += delegate { using (FolderBrowserDialog d = new FolderBrowserDialog()) if (d.ShowDialog(this) == DialogResult.OK) box.Text = d.SelectedPath.EndsWith(App) ? d.SelectedPath : Path.Combine(d.SelectedPath, App); };
            FormClosing += delegate(object s, FormClosingEventArgs e) { e.Cancel = busy; };
            go.Click += delegate
            {
                if (Done) { try { Process.Start(Start(Path.Combine(box.Text, Exe), "")); } catch (Exception e) { MessageBox.Show(this, e.Message, App); } Close(); return; }
                string to = box.Text; busy = true; go.Enabled = pick.Enabled = false; box.ReadOnly = true; bar.Visible = true;
                Thread th = new Thread(delegate()
                {
                    string bad = null;
                    try { Install(Full(to), reg, delegate(int n) { BeginInvoke((Action)delegate { bar.Value = Math.Min(100, n); }); }); } catch (Exception e) { bad = e.Message; }
                    BeginInvoke((Action)delegate
                    {
                        busy = false; go.Enabled = true;
                        if (bad != null) { bar.Visible = false; pick.Enabled = true; box.ReadOnly = false; MessageBox.Show(this, bad, App, MessageBoxButtons.OK, MessageBoxIcon.Error); return; }
                        Done = true; text.Text = T("Instalado. También está en el menú Inicio.", "Installed. It is also in the Start menu."); go.Text = T("Abrir", "Open");
                    });
                });
                th.SetApartmentState(ApartmentState.STA); th.Start();
            };
        }
    }
}
