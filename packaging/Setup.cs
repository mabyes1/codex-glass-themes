using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("ChatGPT Glass Themes Setup")]
[assembly: AssemblyDescription("Current-user Codex theme installer")]
[assembly: AssemblyVersion("2.1.1.0")]
[assembly: AssemblyFileVersion("2.1.1.0")]
internal static class Setup {
    internal static readonly string DefaultRoot=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"CodexGlass");
    static string Option(string[] args,string key) {
        int index=Array.IndexOf(args,key);
        if(index<0)return null;
        if(index+1>=args.Length||args[index+1].StartsWith("--"))throw new ArgumentException("Missing value for "+key);
        return args[index+1];
    }
    internal static string Quote(string value) {
        var result=new StringBuilder("\"");int slashes=0;
        foreach(char c in value){if(c=='\\'){slashes++;continue;}if(c=='"'){result.Append('\\',slashes*2+1);result.Append(c);}else{result.Append('\\',slashes);result.Append(c);}slashes=0;}
        result.Append('\\',slashes*2);result.Append('"');return result.ToString();
    }
    internal static void Extract(string target) {
        target=Path.GetFullPath(target);
        if(Directory.Exists(target)) {
            if((File.GetAttributes(target)&FileAttributes.ReparsePoint)!=0||Directory.GetFileSystemEntries(target).Length!=0)throw new IOException("Extraction requires a new or empty ordinary directory.");
        }else Directory.CreateDirectory(target);
        string prefix=target.TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar;
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
        using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)) {
            foreach(var entry in zip.Entries) {
                if(entry.FullName.IndexOf('\\')>=0||entry.FullName.IndexOf(':')>=0)throw new IOException("Invalid payload path");
                string output=Path.GetFullPath(Path.Combine(target,entry.FullName.Replace('/',Path.DirectorySeparatorChar)));
                if(!output.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))throw new IOException("Payload path escaped extraction directory");
                if(entry.FullName.EndsWith("/")){Directory.CreateDirectory(output);continue;}
                Directory.CreateDirectory(Path.GetDirectoryName(output));
                using(var input=entry.Open())using(var file=new FileStream(output,FileMode.CreateNew,FileAccess.Write))input.CopyTo(file);
            }
        }
    }
    internal static int RunBackend(string action,string root,Action<string> output) {
        string staging=Path.Combine(Path.GetTempPath(),"CodexGlassSetup-"+Guid.NewGuid().ToString("N"));
        try{
            Extract(staging);
            string powershell=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"System32","WindowsPowerShell","v1.0","powershell.exe");
            var info=new ProcessStartInfo(powershell,"-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "+Quote(Path.Combine(staging,"Setup-Theme.ps1"))+" -Action "+action+" -InstallRoot "+Quote(root));
            info.UseShellExecute=false;info.CreateNoWindow=true;info.RedirectStandardOutput=true;info.RedirectStandardError=true;info.StandardOutputEncoding=Encoding.UTF8;info.StandardErrorEncoding=Encoding.UTF8;info.WorkingDirectory=staging;
            using(var process=Process.Start(info)) {
                process.OutputDataReceived+=(sender,e)=>{if(e.Data!=null)output(e.Data);};
                process.ErrorDataReceived+=(sender,e)=>{if(e.Data!=null)output(e.Data);};
                process.BeginOutputReadLine();process.BeginErrorReadLine();process.WaitForExit();return process.ExitCode;
            }
        }finally{
            // This unique directory contains only the embedded ordinary files.
            // Backend state and aliases are created in the installation root.
            if(Directory.Exists(staging))Directory.Delete(staging,true);
        }
    }
    [STAThread] static int Main(string[] args) {
        // A WinExe may have redirected streams without an attached console.
        // Set TextWriters directly; OutputEncoding calls a console API which
        // fails with ERROR_INVALID_HANDLE in that ordinary launch mode.
        var stdout=new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false)){AutoFlush=true};
        var stderr=new StreamWriter(Console.OpenStandardError(),new UTF8Encoding(false)){AutoFlush=true};
        Console.SetOut(stdout);Console.SetError(stderr);
        try{
            string extract=Option(args,"--extract-only");
            if(extract!=null){Extract(extract);Console.WriteLine("Payload extracted.");return 0;}
            string root=Option(args,"--install-root")??DefaultRoot;
            string action=Array.IndexOf(args,"--check-only")>=0?"Check":Array.IndexOf(args,"--stage-only")>=0?"Stage":Array.IndexOf(args,"--uninstall")>=0?"Uninstall":"Install";
            if(Array.IndexOf(args,"--silent")>=0||action=="Check"||action=="Stage")return RunBackend(action,root,Console.WriteLine);
            Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
            using(var form=new SetupForm(root,action))Application.Run(form);
            return 0;
        }catch(Exception error){Console.Error.WriteLine(error.Message);if(Array.IndexOf(args,"--silent")<0&&Array.IndexOf(args,"--extract-only")<0&&Array.IndexOf(args,"--check-only")<0&&Array.IndexOf(args,"--stage-only")<0)MessageBox.Show(error.Message,"ChatGPT Glass Themes",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;}
    }
}
internal sealed class SetupForm:Form {
    readonly string action;readonly Button install,browse;readonly TextBox log,path;readonly Label status;readonly ProgressBar progress;
    bool busy,finished;
    internal SetupForm(string installRoot,string selectedAction) {
        action=selectedAction;Text="ChatGPT Glass Themes";ClientSize=new Size(620,440);FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;BackColor=Color.FromArgb(246,248,252);Font=new Font("Segoe UI",10);
        var title=new Label{Text=action=="Uninstall"?"Uninstall automatic themes":"Make Codex your own.",Location=new Point(28,25),Size=new Size(570,50),Font=new Font(Font.FontFamily,19,FontStyle.Bold),ForeColor=Color.FromArgb(34,43,68)};
        var detail=new Label{Text="ChatGPT.exe · Windows Codex desktop\r\nLaunch Codex normally to apply themes automatically.",Location=new Point(30,80),Size=new Size(560,60)};
        var pathLabel=new Label{Text="Install location",Location=new Point(30,125),AutoSize=true};
        path=new TextBox{Text=installRoot,AccessibleName="Install location",Location=new Point(30,150),Width=452,ReadOnly=action=="Uninstall"};
        browse=new Button{Text="Browse…",Location=new Point(491,148),Size=new Size(99,28),Visible=action!="Uninstall"};
        browse.Click+=Browse;
        status=new Label{Text="Windows 10 22H2 / Windows 11 x64 (build 19045 or later). Install official Codex first.",Location=new Point(30,190),Size=new Size(560,40)};
        progress=new ProgressBar{Location=new Point(30,239),Size=new Size(560,8),Visible=false};
        log=new TextBox{Location=new Point(30,261),Size=new Size(560,99),Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Vertical,BorderStyle=BorderStyle.None,BackColor=BackColor,Font=new Font("Segoe UI",9)};
        install=new Button{Text=action=="Uninstall"?"Uninstall":"Install and enable",Location=new Point(411,381),Size=new Size(179,38),FlatStyle=FlatStyle.Flat,BackColor=Color.FromArgb(73,91,170),ForeColor=Color.White};
        var close=new Button{Text="Close",Location=new Point(297,381),Size=new Size(99,38)};
        close.Click+=(s,e)=>Close();install.Click+=Install;FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};
        Controls.AddRange(new Control[]{title,detail,pathLabel,path,browse,status,progress,log,install,close});
    }
    void Browse(object sender,EventArgs e) {
        using(var dialog=new FolderBrowserDialog()){
            dialog.Description="Choose or create a dedicated folder for Codex Glass Themes.";
            dialog.SelectedPath=path.Text.Trim();
            dialog.ShowNewFolderButton=true;
            if(dialog.ShowDialog(this)==DialogResult.OK)path.Text=dialog.SelectedPath;
        }
    }
    void Append(string text) {
        if(IsDisposed)return;if(InvokeRequired){BeginInvoke(new Action<string>(Append),text);return;}
        if(text.StartsWith("{"))try{
            var value=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string,object>>(text);
            if(value.ContainsKey("ok")){
                if((bool)value["ok"])return;
                text=Convert.ToString(value["error"]);
                object rollback;if(value.TryGetValue("rollbackError",out rollback)&&rollback!=null)text+="\r\nCleanup status: "+Convert.ToString(rollback);
            }
        }catch{}
        log.AppendText(text+Environment.NewLine);
    }
    async void Install(object sender,EventArgs e) {
        if(finished){if(action!="Uninstall")Process.Start(new ProcessStartInfo("explorer.exe","shell:AppsFolder\\OpenAI.Codex_2p2nqsd0c76g0!App"){UseShellExecute=true});Close();return;}
        string root=path.Text.Trim();
        if(root.Length==0){status.Text="Choose an installation folder.";path.Focus();return;}
        busy=true;install.Enabled=false;path.ReadOnly=true;browse.Enabled=false;progress.Visible=true;progress.Style=ProgressBarStyle.Marquee;status.Text="Working, please wait…";
        try {
            int code=await Task.Run(()=>Setup.RunBackend(action,root,Append));
            if(code!=0){status.Text="Not completed. Check the details below and try again.";return;}
            finished=true;status.Text=action=="Uninstall"?"Uninstalled. Your theme preferences and images have been retained.":"Enabled! If Codex is running, exit it completely and reopen it.";install.Text=action=="Uninstall"?"Finish":"Open Codex";
        }catch(Exception error){Append(error.Message);status.Text="Not completed. See the details below.";}
        finally{busy=false;install.Enabled=true;path.ReadOnly=finished||action=="Uninstall";browse.Enabled=!finished;progress.Style=ProgressBarStyle.Blocks;}
    }
}
