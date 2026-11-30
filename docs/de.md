# Umbrel

Überwachen Sie Ihren [Umbrel](https://umbrel.com)-Heimserver in Gladys und starten oder stoppen Sie seine Apps. Gladys spricht direkt in Ihrem Heimnetz mit umbrelOS: keine Cloud, kein zusätzliches Konto.

## Was Sie erhalten

- **Ein Gerät „Umbrel“**: online/offline, CPU-Auslastung und -Temperatur, Speicher- und Festplattennutzung (in % und in GB), freier Speicherplatz, Laufzeit, umbrelOS-Version, verfügbares Update, Anzahl laufender Apps.
- **Ein Gerät pro installierter App** (Nextcloud, Bitcoin Node, Jellyfin…): ein Ein/Aus-Schalter, der die App startet und stoppt, sowie ihre CPU- und Speichernutzung.
- **Szenen-Auslöser, Szenen-Aktionen und ein Dashboard-Widget** (siehe unten).

Benötigt umbrelOS 1.0 oder neuer (Umbrel Home, Umbrel Pro, Raspberry Pi oder jeder Rechner mit umbrelOS).

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store für externe Integrationen.
2. Suchen Sie **Umbrel** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Reiter **Konfiguration** der Integration:

- **Adresse des Umbrel**: die IP-Adresse Ihres Umbrel, z. B. `192.168.1.20`. Sie finden sie in Ihrem Router oder in den **Einstellungen** von umbrelOS. Ein Hostname oder eine vollständige URL (`http://192.168.1.20:80`) funktionieren ebenfalls. **`umbrel.local` funktioniert nicht**: Dieser mDNS-Name kann im Container der Integration nicht aufgelöst werden. Vergeben Sie Ihrem Umbrel im Router eine feste IP-Adresse, damit sie sich nicht ändert.
- **umbrelOS-Passwort**: das Passwort des Eigentümerkontos, das Sie auf der Anmeldeseite von umbrelOS eingeben. Es bleibt in Gladys und wird nur an Ihren Umbrel gesendet.
- **Aktualisierungsintervall**: wie oft der Umbrel gelesen wird, standardmäßig 60 Sekunden (mindestens 30 Sekunden).

Speichern Sie und klicken Sie auf **Verbindung testen**: Die Meldung zeigt die umbrelOS-Version und die Anzahl installierter Apps. Öffnen Sie anschließend den Reiter **Entdeckung** und fügen Sie die gewünschten Geräte hinzu.

Die **Zwei-Faktor-Authentifizierung** muss in den **Einstellungen** von umbrelOS deaktiviert sein: Ein 2FA-Code ändert sich alle 30 Sekunden, Gladys kann ihn nicht für Sie eingeben.

Nach einem abgelehnten Passwort versucht die Integration es nicht weiter (umbrelOS sperrt das Konto nach zu vielen Versuchen): Korrigieren Sie das Passwort und speichern Sie, oder klicken Sie auf **Verbindung testen**.

## Szenen und Dashboards

### Auslöser

- **Umbrel online oder offline**: Der Umbrel antwortet im Netz nicht mehr (nach zwei fehlgeschlagenen Lesevorgängen in Folge) oder wieder. Filter: der Status. Variable: `status` (`online` / `offline`).
- **Umbrel-App gestartet oder gestoppt**: Eine App wurde außerhalb von Gladys gestartet oder gestoppt (in umbrelOS, nach einem Absturz oder einem Update). Filter: die App, der neue Status. Variablen: `app_name`, `app_id`, `state` (`running` / `stopped`).
- **umbrelOS-Update verfügbar**: Eine neue umbrelOS-Version ist verfügbar. Einmal pro Version ausgelöst, alle 6 Stunden geprüft. Variablen: `version`, `current_version`.

Um Szenen-Schleifen zu vermeiden, lösen Aktionen, die Gladys selbst anfordert (eine App per Schalter oder Szene starten, den Umbrel neu starten), diese Auslöser nicht aus.

### Aktionen

- **Umbrel-App starten / stoppen / neu starten**: Wählen Sie die App. Ausgabe: `state`, der Status der App danach.
- **Umbrel jetzt lesen**: Ausgaben `online`, `cpu_usage`, `cpu_temperature`, `memory_usage`, `storage_usage` (in %), `running_apps`, `update_available` für die nächsten Aktionen der Szene (z. B. „wenn die Festplatte über 90 % liegt, schicke mir eine Nachricht“).
- **Umbrel neu starten** / **Umbrel herunterfahren**: z. B. um den Umbrel sauber herunterzufahren, wenn Ihre USV einen Stromausfall meldet.

### Dashboard-Widget

Das Widget **Umbrel** zeigt Anzeigen für CPU, Speicher und Festplatte, die CPU-Temperatur, die installierten Apps mit ihrem Status, die Verbindung, die umbrelOS-Version, den Update-Status und die Laufzeit. Die Schaltfläche **Aktualisieren** liest den Umbrel sofort.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Forum der Gladys-Community](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-umbrel/issues).
