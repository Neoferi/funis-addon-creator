/**
 * Firma digital de Windows (Authenticode) con marca de tiempo.
 *
 *   node scripts/sign.js            firma el programa de release/public
 *   node scripts/sign.js --setup    firma el instalador de release/salida
 *   … --verify                      no firma: solo comprueba (para la firma en la nube de Azure)
 *   … --required                    versión oficial: sin certificado, o si algo no queda válido, termina con error
 *
 * Certificado: FAC_SIGN_PFX (ruta del .pfx) y FAC_SIGN_PASSWORD. Sin ellos no firma y lo dice.
 * FAC_SIGN_TIMESTAMP cambia el servidor de hora. La contraseña nunca va en una línea de órdenes ni se escribe.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const has = (x) => process.argv.includes(x), required = has('--required'), verify = has('--verify'), pfx = process.env.FAC_SIGN_PFX, { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
// esbuild.exe y las .dll son de otros autores: no se firman con nuestro nombre
const root = 'release/public/Funis Addon Creator', files = (has('--setup') ? [`release/salida/Funis-Addon-Creator-${version}-instalar.exe`] : [root + '/Funis Addon Creator.exe', root + '/Mantenimiento.exe']).map((f) => path.resolve(f));
for (const f of files) if (!fs.existsSync(f)) { console.error('No existe', f); process.exit(1); }
if (!pfx && !verify) {
  if (required) { console.error('✖ Versión oficial sin certificado: no se publica. Mira docs/FIRMA-Y-PUBLICACION.md'); process.exit(1); }
  console.log('Sin firma: no hay certificado (FAC_SIGN_PFX). Válido solo para uso propio o borradores.');
  process.exit(0);
}
if (pfx && !fs.existsSync(pfx)) { console.error('✖ No existe el certificado indicado en FAC_SIGN_PFX'); process.exit(1); }

const kits = 'C:/Program Files (x86)/Windows Kits/10/bin', signtool = fs.existsSync(kits) ? fs.readdirSync(kits).filter((v) => /^10\./.test(v)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((v) => `${kits}/${v}/x64/signtool.exe`).find((f) => fs.existsSync(f)) : null;
if (!signtool) { console.error('✖ Falta signtool.exe (Windows SDK)'); process.exit(1); }
const ps = (cmd, env = {}) => execFileSync(path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', '$ErrorActionPreference="Stop";[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + cmd], { env: { ...process.env, ...env, PSModulePath: '' }, encoding: 'utf8', windowsHide: true }).trim();

if (!verify) {
  // El certificado entra un momento en el almacén del usuario y sale al terminar, salvo que ya estuviera
  // Con .NET y no con «Cert:», que en este modo de PowerShell puede no estar y diría que el certificado no existe
  const STORE = '$s=New-Object Security.Cryptography.X509Certificates.X509Store "My","CurrentUser";$s.Open("ReadWrite");', FIND = '$old=@($s.Certificates.Find("FindByThumbprint",$t,$false));';
  const [thumb, had] = ps(STORE + '$c=New-Object Security.Cryptography.X509Certificates.X509Certificate2 $env:FAC_SIGN_PFX,$env:FAC_SIGN_PASSWORD,"UserKeySet,PersistKeySet";if(-not $c.HasPrivateKey){throw "El .pfx no lleva clave privada"};$t=$c.Thumbprint;' + FIND + 'if($old.Count -eq 0){$s.Add($c)};$s.Close();"$t $($old.Count -gt 0)"').split(' ');
  try {
    const url = process.env.FAC_SIGN_TIMESTAMP || 'http://timestamp.digicert.com';
    for (let i = 1; ; i++) try { execFileSync(signtool, ['sign', '/sha1', thumb, '/fd', 'SHA256', '/tr', url, '/td', 'SHA256', '/d', 'Funis Addon Creator', ...files], { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true }); break; } catch (e) { if (i >= 3) throw new Error('No se pudo firmar', { cause: e }); console.log('Reintento: el servidor de hora no respondió'); }
  } finally { if (had === 'False') ps(STORE + '$t=$env:FAC_THUMB;' + FIND + 'foreach($c in $old){$k=[Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($c);$s.Remove($c);if($k -is [Security.Cryptography.RSACng]){$k.Key.Delete()}elseif($k){$k.PersistKeyInCsp=$false;$k.Clear()}};if(@($s.Certificates.Find("FindByThumbprint",$t,$false)).Count){throw "El certificado sigue en el almacén"};$s.Close()', { FAC_THUMB: thumb }); }
}

let bad = 0;
for (const f of files) {
  const s = JSON.parse(ps('$s=Get-AuthenticodeSignature -LiteralPath $env:FAC_FILE;@{status=[string]$s.Status;who=[string]$s.SignerCertificate.Subject;time=[string]$s.TimeStamperCertificate.Subject}|ConvertTo-Json -Compress', { FAC_FILE: f })), ok = s.status === 'Valid' && !!s.time;
  let tool = true;
  try { execFileSync(signtool, ['verify', '/pa', '/v', f], { stdio: ['ignore', ok ? 'ignore' : 'inherit', 'inherit'], windowsHide: true }); } catch { tool = false; }
  console.log(ok && tool ? '✔' : '✖', path.basename(f), '·', s.status, '·', s.who || 'sin firma', '·', s.time ? 'con marca de tiempo' : 'SIN marca de tiempo');
  if (!ok || !tool) bad++;
}
if (bad) { console.error('✖ La firma no es válida: no publiques estos archivos'); process.exit(1); }
