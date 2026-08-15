# Sentinel Local — Node.js/TypeScript

Implementación paralela y reorganizada del monitor tipo caja negra. No modifica ni depende de la versión Python.

## Funcionalidades

- CPU, temperatura, RAM, swap, almacenamiento, I/O, red, uptime y procesos.
- GPU NVIDIA mediante `nvidia-smi`: temperatura, carga, VRAM, potencia, ventilador, clocks y enlace PCIe.
- llama.cpp: health, modelo, build, tokens de entrada/salida, tokens por segundo, solicitudes, slots, contexto y parámetros.
- SQLite WAL con migraciones versionadas, muestras rotativas e incidentes permanentes.
- Alertas por temperaturas, VRAM y discos.
- Incidente automático después de un apagado no limpio.
- Snapshot completo adjunto a cada incidente.
- API validada y panel web responsivo.
- Acceso HTTP limitado a loopback y redes internas, incluso al escuchar en todas las interfaces.

## Requisitos

- Node.js 20 o 22 LTS. Node 24 no está admitido por la dependencia nativa actual.
- Build tools de C++ para instalar `better-sqlite3` si npm no dispone de un binario precompilado.
- Driver NVIDIA con `nvidia-smi` disponible en `PATH`.
- `llama-server` iniciado con `--metrics --slots` para telemetría completa.

## Windows

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\install-windows.ps1
.\scripts\start-windows.ps1
```

Abra [http://127.0.0.1:8788](http://127.0.0.1:8788) o use la IP privada del servidor desde otro equipo de la LAN. La versión Node usa el puerto `8788` para poder ejecutarse junto a la versión Python.

Ejemplo de llama.cpp:

```powershell
.\llama-server.exe --metrics --slots ... *>> C:\llama\llama-server.log
```

Configure la ruta del log y los demás valores en `.env`.

## Ubuntu

```bash
./scripts/install-ubuntu.sh
sudo cp deploy/sentinel-node.service /etc/systemd/system/
# Ajuste User, WorkingDirectory y ExecStart.
sudo systemctl daemon-reload
sudo systemctl enable --now sentinel-node
```

## Desarrollo

```bash
npm install
npm run dev
npm run check
npm run build
```

La base queda en `data/sentinel.db`. Los eventos y muestras vencen según la retención configurada; los incidentes no se eliminan automáticamente.

## Estructura

```text
src/
  collectors/       Adaptadores de sistema, NVIDIA y llama.cpp
  domain/           Tipos, validación y reglas de alertas
  http/             API y archivos estáticos
  infrastructure/   SQLite y ejecución controlada de comandos
  services/         Ciclo de captura y apagado limpio
public/              Panel sin toolchain de frontend
tests/               Parsers y normalización
```

El panel no tiene autenticación. Por defecto escucha en todas las interfaces, pero rechaza conexiones cuyo origen no sea loopback, una red privada IPv4, link-local o una dirección local IPv6. La validación usa la IP del socket y no confía en `X-Forwarded-For`. Mantenga igualmente el puerto `8788` bloqueado en el router y el firewall perimetral; un proxy inverso local necesitará su propia restricción de red.

Las líneas de comando completas de los procesos no se almacenan, porque pueden contener claves o tokens. El endpoint de logs lee como máximo 4 MiB desde el final del archivo configurado.
