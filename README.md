# Sentinel Local — Node.js/TypeScript

Implementación paralela y reorganizada del monitor tipo caja negra. No modifica ni depende de la versión Python.

## Funcionalidades

- CPU, temperatura, RAM, swap, almacenamiento, I/O, red, uptime y procesos.
- GPU NVIDIA mediante `nvidia-smi`: temperatura, carga, VRAM, potencia, ventilador, clocks y enlace PCIe.
- llama.cpp: health, modelo, build, tokens de entrada/salida, tokens por segundo, solicitudes, slots, contexto y parámetros.
- SQLite WAL en modo durable, con migraciones versionadas, muestras rotativas e incidentes permanentes.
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
```

El instalador registra e inicia la tarea programada `SentinelLocalNode` para el usuario actual. A partir de entonces Sentinel arranca automáticamente al iniciar sesión. `scripts\start-windows.ps1` queda disponible para ejecución manual y diagnóstico.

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

Sentinel debe permanecer ejecutándose como servicio para funcionar como caja negra. Guarda una muestra completa cada `SENTINEL_SAMPLE_INTERVAL_MS`. Si encuentra la marca de ejecución después de reiniciar, crea un incidente de apagado inesperado con los 15 minutos de telemetría previos al corte, conservados permanentemente aunque venza la retención normal. La investigación se abre desde **Incidentes → Analizar estado previo** y muestra la duración sin telemetría, la secuencia de CPU, temperaturas, RAM, GPU y discos, además de la última muestra completa. Una pérdida instantánea de energía no permite conocer por software la causa eléctrica exacta, pero conserva toda la evidencia que llegó a confirmarse.

La detección de llama.cpp usa la URL `SENTINEL_LLAMA_BASE_URL` y funciona aunque `/health` no esté habilitado si responden `/metrics`, `/slots`, `/props` o `/v1/models`. La URL consultada aparece en la pantalla de Inferencia. Si llama.cpp usa otro puerto, ajústelo en `.env`.

Las líneas de comando completas de los procesos no se almacenan, porque pueden contener claves o tokens. El endpoint de logs lee como máximo 4 MiB desde el final del archivo configurado.
