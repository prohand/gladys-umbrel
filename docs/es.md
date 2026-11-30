# Umbrel

Supervise su servidor doméstico [Umbrel](https://umbrel.com) desde Gladys e inicie o detenga sus apps. Gladys se comunica directamente con umbrelOS en su red local: sin nube y sin cuenta adicional.

## Qué obtiene

- **Un dispositivo «Umbrel»**: en línea / sin conexión, uso y temperatura de la CPU, uso de memoria y de almacenamiento (en % y en GB), almacenamiento libre, tiempo activo, versión de umbrelOS, actualización disponible, número de apps en ejecución.
- **Un dispositivo por app instalada** (Nextcloud, Bitcoin Node, Jellyfin…): un interruptor de encendido/apagado que inicia y detiene la app, además de la CPU y la memoria que usa.
- **Disparadores, acciones de escena y un widget de panel** (ver más abajo).

Requiere umbrelOS 1.0 o posterior (Umbrel Home, Umbrel Pro, Raspberry Pi o cualquier ordenador con umbrelOS).

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Umbrel** y haga clic en **Instalar**.
3. Espere a que el contenedor arranque: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** de la integración:

- **Dirección del Umbrel**: la dirección IP de su Umbrel, por ejemplo `192.168.1.20`. La encontrará en su router, o en los **Ajustes** de umbrelOS. Un nombre de host o una URL completa (`http://192.168.1.20:80`) también funcionan. **`umbrel.local` no funciona**: este nombre mDNS no se puede resolver desde el contenedor de la integración. Asigne una IP fija a su Umbrel en el router para que no cambie.
- **Contraseña de umbrelOS**: la contraseña de la cuenta del propietario, la que escribe en la página de inicio de sesión de umbrelOS. Se queda en Gladys y solo se envía a su Umbrel.
- **Intervalo de actualización**: la frecuencia de lectura del Umbrel, 60 segundos por defecto (30 segundos como mínimo).

Guarde y haga clic en **Probar la conexión**: el mensaje indica la versión de umbrelOS y el número de apps instaladas. Por último, abra la pestaña **Descubrimiento** y añada los dispositivos que desee.

La **autenticación en dos pasos** debe estar desactivada en los **Ajustes** de umbrelOS: un código 2FA cambia cada 30 segundos y Gladys no puede introducirlo por usted.

Tras una contraseña rechazada, la integración deja de intentarlo (umbrelOS bloquea la cuenta tras demasiados intentos): corrija la contraseña y guarde, o haga clic en **Probar la conexión**.

## Escenas y paneles

### Disparadores

- **Umbrel en línea o sin conexión**: el Umbrel dejó de responder en la red (tras dos lecturas fallidas seguidas), o vuelve a responder. Filtro: el estado. Variable: `status` (`online` / `offline`).
- **App de Umbrel iniciada o detenida**: una app se inició o se detuvo fuera de Gladys (desde umbrelOS, tras un fallo o una actualización). Filtros: la app, el nuevo estado. Variables: `app_name`, `app_id`, `state` (`running` / `stopped`).
- **Actualización de umbrelOS disponible**: hay una nueva versión de umbrelOS disponible. Se emite una vez por versión, comprobado cada 6 horas. Variables: `version`, `current_version`.

Para evitar bucles de escenas, lo que el propio Gladys solicita (iniciar una app con el interruptor o una escena, reiniciar el Umbrel) no emite estos disparadores.

### Acciones

- **Iniciar / Detener / Reiniciar una app de Umbrel**: elija la app. Salida: `state`, el estado de la app después de la acción.
- **Leer el Umbrel ahora**: salidas `online`, `cpu_usage`, `cpu_temperature`, `memory_usage`, `storage_usage` (en %), `running_apps`, `update_available`, para las siguientes acciones de la escena (por ejemplo, «si el almacenamiento supera el 90 %, envíame un mensaje»).
- **Reiniciar el Umbrel** / **Apagar el Umbrel**: por ejemplo, para apagar el Umbrel de forma segura cuando su SAI indique un corte de luz.

### Widget de panel

El widget **Umbrel** muestra indicadores de CPU, memoria y almacenamiento, la temperatura de la CPU, las apps instaladas con su estado, la conexión, la versión de umbrelOS, el estado de las actualizaciones y el tiempo activo. Su botón **Actualizar** lee el Umbrel de inmediato.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad de Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-umbrel/issues).
