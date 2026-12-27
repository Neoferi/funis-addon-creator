/** Compila installer/Instalador.cs con el compilador que trae Windows. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CSC = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe');
export const hasCsc = () => fs.existsSync(CSC);
const MANIFEST = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo><compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application></compatibility><application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true</dpiAware><longPathAware xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">true</longPathAware></windowsSettings></application></assembly>`;

/** zip: con él se crea el instalador; sin él, Mantenimiento.exe */
export function compile(out, { zip = null, version = '0.0.0', icon = 'assets/icon.ico', source = 'installer/Instalador.cs' } = {}) {
  if (!hasCsc()) throw new Error('No está el compilador de C# de Windows (.NET Framework 4)');
  const dir = path.dirname(path.resolve(out)), man = path.join(dir, 'manifiesto.tmp.xml'), info = path.join(dir, 'version.tmp.cs');
  fs.writeFileSync(man, MANIFEST);
  fs.writeFileSync(info, `\uFEFFusing System.Reflection;\n[assembly: AssemblyTitle("Funis Addon Creator")]\n[assembly: AssemblyProduct("Funis Addon Creator")]\n[assembly: AssemblyCompany("Funis")]\n[assembly: AssemblyVersion("${version}.0")]\n[assembly: AssemblyInformationalVersion("${version}")]\n`);
  try {
    execFileSync(CSC, ['/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/warnaserror+', '/codepage:65001', '/out:' + path.resolve(out), '/win32manifest:' + man, ...(icon && fs.existsSync(icon) ? ['/win32icon:' + path.resolve(icon)] : []), ...(zip ? [`/resource:${path.resolve(zip)},programa.zip`] : []), '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.Core.dll', path.resolve(source), info], { encoding: 'utf8', stdio: 'pipe', windowsHide: true });
  } catch (e) { throw new Error('No se compiló: ' + (e.stdout || e.message)); } finally { fs.rmSync(man, { force: true }); fs.rmSync(info, { force: true }); }
}
