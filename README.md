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

## Requisitos

- Node.js 20 o posterior.
- Build tools de C++ para instalar `better-sqlite3` si npm no dispone de un binario precompilado.
- Driver NVIDIA con `nvidia-smi` disponible en `PATH`.
- `llama-server` iniciado con `--metrics --slots` para telemetría completa.

## Windows

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\install-windows.ps1
.\scripts\start-windows.ps1
```

Abra [http://127.0.0.1:8788](http://127.0.0.1:8788). La versión Node usa el puerto `8788` para poder ejecutarse junto a la versión Python.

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

El panel no tiene autenticación. Mantenga `127.0.0.1` o protéjalo con firewall/reverse proxy; no debe exponerse directamente a Internet.
