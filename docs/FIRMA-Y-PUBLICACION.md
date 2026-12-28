# Firmar y publicar una versión

`release.yml` compila, prueba, firma y deja un **borrador** en Releases. Nunca publica solo.

| Cómo se lanza | Sin certificado | Con certificado |
|---|---|---|
| Etiqueta `vX.Y.Z` | **Falla** | Firma, comprueba y deja el borrador |
| Botón *Run workflow* con «oficial» marcado | **Falla** | Igual que con la etiqueta |
| Botón *Run workflow* sin marcar | Borrador titulado «BORRADOR SIN FIRMA» | Firma, comprueba y deja el borrador |
| En tu equipo, `npm run release` | Sin firma, y lo dice | Firma con tu `.pfx` |

Crea archivos en `release/salida`: el ZIP portable, el instalador opcional y, en GitHub, `SHA256SUMS.txt`.

## 1. Elegir el certificado

- **Azure Artifact Signing** (antes Trusted Signing): la clave no sale de Microsoft. Es de pago y verifica tu identidad. No está disponible en todos los países: compruébalo en Azure antes de contar con ello.
- **Archivo `.pfx`**: solo sirve si ya tienes uno. Desde junio de 2023, los certificados públicos nuevos van en un dispositivo físico o en la nube y no se entregan como archivo.
- Un certificado creado por ti (autofirmado) **no sirve**: Windows no lo reconoce y la comprobación falla a propósito.

Firmar enseña tu nombre en lugar de «Editor desconocido». El aviso de SmartScreen puede seguir saliendo hasta que el programa tenga suficientes descargas.

## 2. Preparar GitHub (una vez)

1. En el repositorio: **Settings → Environments → New environment**, con el nombre `publicar`.
2. En **Deployment branches and tags**, permite solo `main` y las etiquetas `v*`. Si quieres, añádete en **Required reviewers**: nada se firma sin tu visto bueno.
3. Carga ahí los secretos de una de las dos opciones. Los pones tú: no los pegues en un chat, ni en el código, ni en un issue.

### Opción A: `.pfx`

| Secreto | Contenido |
|---|---|
| `WINDOWS_PFX_BASE64` | El `.pfx` convertido a texto |
| `WINDOWS_PFX_PASSWORD` | Su contraseña |

Para copiar el `.pfx` como texto al portapapeles:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\ruta\firma.pfx')) | Set-Clipboard
```

### Opción B: Azure

| Tipo | Nombre | Contenido |
|---|---|---|
| Secreto | `AZURE_CLIENT_ID` | Id. de la aplicación registrada en Entra |
| Secreto | `AZURE_TENANT_ID` | Id. del directorio |
| Secreto | `AZURE_SUBSCRIPTION_ID` | Id. de la suscripción |
| Variable | `AZURE_SIGN_ENDPOINT` | Dirección de tu región, por ejemplo `https://weu.codesigning.azure.net/` |
| Variable | `AZURE_SIGN_ACCOUNT` | Nombre de la cuenta de firma |
| Variable | `AZURE_SIGN_PROFILE` | Nombre del perfil de certificado |

En Azure:

1. En la aplicación registrada, **Certificates & secrets → Federated credentials → GitHub Actions**: tu usuario, este repositorio, tipo **Environment** y nombre `publicar`. Así no hay ninguna contraseña que guardar.
2. En la cuenta de firma, da a esa aplicación el rol **Artifact Signing Certificate Profile Signer**.

Si están las dos opciones, se usa el `.pfx`.

## 3. Probar antes de una versión oficial

1. **Actions → Preparar versión → Run workflow**, sin marcar «oficial».
2. En el paso «Comprobar todas las firmas» tiene que salir `✔ … Valid … con marca de tiempo` en los tres programas.
3. Descarga del borrador el instalador y compruébalo en tu equipo:

```powershell
& (Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\*\x64\signtool.exe' | Select-Object -Last 1).FullName verify /pa /v '.\Funis-Addon-Creator-1.7.0-instalar.exe'
```

Tiene que decir `Successfully verified` y `The signature is timestamped`. La marca de tiempo es lo que mantiene válida la firma cuando el certificado caduca. Sin instalar nada:

```powershell
Get-AuthenticodeSignature '.\Funis-Addon-Creator-1.7.0-instalar.exe' | Format-List Status, SignerCertificate, TimeStamperCertificate
```

4. Borra el borrador de prueba.

## 4. Lista para publicar

- [ ] `npm test` y `npm run test:ui` pasan.
- [ ] Versión nueva en `package.json` y notas en `docs/NOTAS-X.Y.Z.md`.
- [ ] Probado dentro de Minecraft lo que haya cambiado.
- [ ] Etiqueta `vX.Y.Z`, igual que la versión, subida a GitHub.
- [ ] «Preparar versión» en verde.
- [ ] Descargar el ZIP y el instalador del borrador, y abrirlos en un equipo limpio.
- [ ] Las huellas coinciden con `SHA256SUMS.txt` (`Get-FileHash archivo`).
- [ ] **Publish release**. Desde ese momento, los programas instalados pueden avisar de la versión nueva.

No cambies los archivos de una versión ya publicada: saca otra. Cuando publiques una versión firmada, firma también las siguientes con el mismo nombre: el programa rechaza actualizarse a una sin firma o de otro autor.

## Si algo falla

| Mensaje | Qué hacer |
|---|---|
| `Versión oficial sin certificado` | Faltan secretos en el entorno `publicar`, o alguno está vacío |
| `NotSigned` o `SIN marca de tiempo` | Lanza otra vez el trabajo: el servidor de hora pudo no responder. Con `.pfx` puedes cambiarlo con `FAC_SIGN_TIMESTAMP` |
| `UnknownError` o `NotTrusted` | El certificado no lo emite una entidad que Windows reconozca |
| Azure `403` | Falta el rol del paso 2, o la dirección es de otra región |
| `AADSTS70021` | La credencial federada no es del entorno `publicar` |
