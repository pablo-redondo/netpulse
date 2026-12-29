# NetPulse

NetPulse comprueba cada pocos minutos si un puñado de servicios públicos de
internet siguen en pie, guarda cuánto tardan en responder y lo pinta en un
panel: disponibilidad, latencia histórica y una vista de segmentación de red.

Lo monté para juntar en un proyecto las dos mitades de lo que estudio: la parte
de redes (ASIR) y la de desarrollo web (DAW). De ahí que no se limite a hacer
peticiones HTTP y ya está, sino que baje también a resolución DNS y a conexión
TCP a pelo.

**Demo:** [netpulse.pablo-redondo.dev](https://netpulse.pablo-redondo.dev). La
API se duerme tras 15 minutos sin visitas, así que la primera carga puede tardar.

![Panel: un switch con un puerto por cada servicio vigilado](docs/capturas/panel.webp)

| Topología | Un servicio |
|---|---|
| ![La red dibujada como un armario cableado](docs/capturas/topologia.webp) | ![Latencia de un servicio frente a lo que es normal en él](docs/capturas/servicio.webp) |

![Página de estado con una caída en curso](docs/capturas/estado.webp)

El diseño completo, con las decisiones y por qué se tomaron, está en
[`DESIGN.md`](./DESIGN.md).

## Qué monitoriza

Son veintiún servicios públicos, elegidos para cubrir los cinco tipos de
comprobación. Ninguno es infraestructura mía: son sitios que ya reciben tráfico
de medio mundo. El catálogo completo vive en un único sitio,
[`apps/api/src/admin/seed-data.ts`](./apps/api/src/admin/seed-data.ts), del
que tiran tanto el seed de desarrollo como el de producción.

| Servicio (ejemplos) | Check | Qué hace exactamente |
|---|---|---|
| GitHub, Google, Cloudflare, GitHub API | HTTP | GET a la URL, mide el tiempo hasta la respuesta |
| Wikipedia, DuckDuckGo | HTTP + contenido | Además del código, comprueba que el body contiene un texto concreto |
| Cloudflare / Google / GitHub DNS | DNS | Resuelve un hostname preguntándole a un resolver público distinto |
| GitHub TCP:443, Gmail IMAP TCP:993... | TCP | Abre un socket al puerto y lo cierra, sin hablar el protocolo de aplicación |
| Cloudflare / GitHub / Google / Docker Hub TLS | TLS | Abre un handshake TLS y mira cuántos días le quedan al certificado |
| Cloudflare NTP, Google NTP | NTP | Cliente NTP propio por UDP: calcula el desfase entre el reloj local y el del servidor |

Un check HTTP se da por bueno si el código es menor que 400 y, si el servicio
tiene `expectedContent` configurado, si además el body contiene ese texto —útil
para detectar una web que responde 200 pero sirve una página de error o un
placeholder. Hay una excepción: si el servicio contesta que se han hecho demasiadas
peticiones (un 429, o el 403 con el contador a cero de GitHub), cuenta como
correcto. Desde Render la IP se comparte con otros, así que pasa a menudo, y quien
pide ir más despacio está en pie. Los de DNS y TCP no tienen código de estado: cuentan como
correctos si la resolución devuelve al menos una dirección o si el socket
llega a conectar. El de TLS falla si el certificado ya caducó o si le quedan
menos de 14 días, para poder avisar antes de que caduque de verdad. El de NTP
falla si la respuesta viene con stratum inválido (0 o ≥16, que en el protocolo
significa "no confíes en esta hora").

Cada comprobación, además de si fue bien o mal, guarda un detalle técnico
propio del protocolo —el header `Server` en HTTP, las IPs resueltas en DNS, la
IP remota en TCP, la versión TLS y el emisor del certificado, el desfase de
reloj en milisegundos en NTP—, visible en la tabla de últimas comprobaciones
de cada servicio.

Las peticiones HTTP van con un `User-Agent` identificable
(`NetPulse-Monitor/1.0 (portfolio project)`), para que cualquiera que mire sus
logs y se pregunte quién le está dando la lata pueda saber de dónde sale.

El intervalo por defecto es de cinco minutos. Podría ser menos, pero son
servicios de terceros que no me han dado permiso para nada, así que prefiero
pasarme de discreto que de insistente.

## Por qué no hay ping

Lo primero que pide el cuerpo en un proyecto así es un ping de toda la vida. No
lo hay, y no es por pereza.

Un ping ICMP necesita un raw socket, y abrir un raw socket requiere privilegios
elevados: `CAP_NET_RAW` en Linux, o directamente root. Node no da acceso a raw
sockets desde la API estándar. Las librerías de npm que prometen "ping" casi
siempre hacen una de dos cosas: o piden esa capability, o —lo más común—
lanzan el binario `ping` del sistema con `child_process` y parsean su salida.

Esa segunda vía es la que me hizo descartarlo. Significa depender de que exista
un binario concreto, de que su salida tenga el formato que esperas y de que la
plataforma donde despliegues te deje ejecutarlo. En un contenedor de un PaaS
como Render eso no está garantizado ni de lejos, y cuando falla lo hace de una
forma bastante fea: el check no es que dé "caído", es que revienta.

La alternativa que uso es el check TCP. Abrir un socket a un puerto conocido
—el 443 de un servidor web, el 53 de un resolver— responde a la misma pregunta
que quería responder con el ping: ¿llego hasta ahí, y cuánto tardo? La
diferencia es que `net.Socket` es API de primera clase en Node, se comporta
igual en cualquier sitio donde lo despliegues y mide un tiempo que además es
más representativo de lo que sufre un usuario real, porque incluye el
establecimiento de conexión y no solo el ida y vuelta de la capa de red.

Dicho de otro modo: se pierde el ICMP puro, pero se gana algo que funciona
siempre y que mide algo más útil.

El check TLS nació de la misma lógica: es otra comprobación "de red" que no
necesita privilegios especiales —`tls.connect` es API estándar de Node— y que
además resuelve un problema real y muy típico en ASIR, el del certificado que
caduca un fin de semana y nadie se entera hasta que un usuario se lo encuentra.

El check NTP va un paso más allá: en vez de envolver una librería, implementa
el protocolo a mano sobre `node:dgram` —un socket UDP normal, sin privilegios—
construyendo el paquete de 48 bytes de NTPv3 y aplicando la fórmula clásica de
sincronización con las cuatro marcas de tiempo (T1–T4) para calcular el
desfase de reloj. Es el hueco que dejó el ping: un protocolo de verdad, a
bajo nivel, que no depende de ningún binario del sistema.

## Incidentes y alertas

Cada comprobación fallida no genera ruido por sí sola: lo que importa es el
tramo continuo de caída, no cada intento individual. `IncidentsService` abre un
incidente cuando la mayoría de las sondas deja de ver un servicio y lo cierra
cuando la mayoría lo recupera; mientras tanto, los fallos repetidos no crean
nada nuevo. Cada incidente guarda quién lo confirmó y cuántas sondas votaban.

Cada caída tiene además su informe (`/incidents/:id`): qué vio cada sonda minuto a
minuto, en qué orden pasó todo, con qué errores y qué más se cayó a la vez. La
duración se da como un intervalo, "entre 41 y 51 min". Midiendo cada cinco
minutos no se sabe el segundo exacto en que empezó, solo que fue entre la última
respuesta buena y el primer fallo.

Si se configura `ALERT_WEBHOOK_URL` (un webhook entrante de Discord o Slack),
`NotificationsService` manda un aviso al abrir y al resolver cada incidente.
Sin esa variable, no pasa nada: es una función opcional, pensada para no ser
un requisito para que el resto de NetPulse funcione. También avisa si una sonda
deja de dar señales.

## Las sondas: medir desde varios sitios

Durante un tiempo NetPulse medía solo desde Render, y eso tiene un problema de
base: cuando algo no responde, no puedes saber si se ha caído el servicio o si
la que falla es tu propia conexión. La única forma de distinguirlo es preguntar
desde otro sitio.

Para eso está el agente (`apps/agent`): un programa pequeño que se instala donde
quieras, hace las mismas comprobaciones que el servidor y le manda los
resultados. El servidor es una sonda más y su ronda entra por el mismo código.
Cómo instalar una está en [`apps/agent/README.md`](./apps/agent/README.md).

**Cómo se decide.** Mayoría estricta de las sondas que votan. Con una sola,
manda ella. Con dos, tienen que coincidir. Con tres, bastan dos. En un empate no
se abre ni se cierra nada, que es lo que evita un baile de avisos cuando las
sondas están divididas.

**Quién no vota.** La que lleva hora y media sin dar señales, y la que se ha
quedado sin red. Lo segundo se nota porque le falla casi todo a la vez: el
catálogo son empresas distintas, y es bastante más probable un router apagado
que una caída simultánea de todas. El corte está en el 60 % porque una caída
gorda de Cloudflare arrastraría en torno a un tercio del catálogo, y eso sí hay
que contarlo. Las medidas de una sonda sin red se guardan, pero no entran en la
disponibilidad.

**Qué pasa si el servidor no está.** El agente sigue midiendo, guarda las rondas
en disco (hasta una semana) y las entrega al volver. Si manda algo y no le llega
la respuesta, lo reenvía: cada ronda lleva un identificador y una restricción
única en Postgres descarta lo repetido, así que no se cuenta dos veces.

**Por qué el agente habla poco.** Lo natural sería enviar cada cinco minutos,
pero cada envío despierta a Render y a Neon, y tenerlos siempre encendidos se
come las horas de cómputo del plan gratuito. Así que solo avisa al momento si
cambia algo, y si no, una vez a la hora con todo lo acumulado. El silencio
también informa: quiere decir "todo sigue igual". Las entregas van en punto para
que varias sondas despierten al servidor una vez, y no una cada una.

**Las latencias no se promedian entre sondas.** Oregón y Madrid miden cosas
distintas, y la media daría un salto cada vez que una se desconecta sin que el
servicio hubiera cambiado. La gráfica usa la sonda que más horas cubre, y en el
detalle de cada servicio se ve lo que mide cada una.

**Seguridad.** Cada sonda tiene su token. Se enseña una sola vez, en la base de
datos solo está su hash y se puede revocar al momento. El agente únicamente hace
conexiones salientes, y el catálogo lo reparte el servidor: con un token se
puede informar sobre los servicios que ya existen, nunca añadir un destino. Lo
que sí podría hacer un token robado es mentir, y por eso una sola sonda no basta
para abrir un incidente en cuanto hay otras votando.

## Cuando no se cae, pero va fatal

Un servicio que tarda diez veces más de lo normal cuenta como disponible, y sin
embargo algo le pasa. Poner un límite fijo no sirve: 200 ms es normal para una
página y una barbaridad para un NTP. Así que cada servicio se compara consigo
mismo.

**Qué es lo normal.** Las dos últimas semanas de ese servicio, desde esa misma
sonda. Uso la mediana y la desviación absoluta mediana en vez de la media y la
desviación típica, porque un solo pico de cinco segundos infla estas dos hasta
que nada vuelve a parecer lento. Se calcula sobre logaritmos, ya que la latencia
tiene un suelo pero no un techo. Con menos de doce horas de histórico no opina.

**Cuándo salta.** Tres medidas seguidas por encima del límite, que además tiene
que ser al menos el doble de lo normal y 50 ms más. Para darlo por terminado hay
que bajar claramente, no rozar el límite, o un servicio en la frontera estaría
abriendo y cerrando todo el rato.

**Quién decide.** La mayoría de las sondas, igual que con las caídas. Y si a una
sonda le va lento casi todo, la lenta es su conexión, así que no opina.

Lo peor que le puede pasar a algo así es avisar por nada, porque lo acabas
ignorando. Hay un test que simula 21 servicios durante 30 días, con ruido, ritmo
de día y noche y picos sueltos, y exige cero falsas alarmas. Son datos
simulados: en la red de verdad puede haber casos que no se me han ocurrido.

Una limitación: el agente no conoce el histórico, así que no puede avisar al
momento de que algo va lento, solo de que ha caído. Lo que vea él se sabe en su
siguiente entrega, como mucho una hora después.

## La vista de topología es ilustrativa

Esto conviene dejarlo claro antes de que nadie se lleve una impresión
equivocada al abrir la pestaña de topología.

Las VLAN, las subredes y el router que aparecen en ese diagrama **están
puestos a mano**. Cada servicio lleva un campo `vlanGroup` que le asigno yo en
el seed, con un rango CIDR inventado del estilo `10.0.10.0/24`. NetPulse no
tiene acceso a routers ni a switches, no hace SNMP, no escanea nada y no
descubre absolutamente ninguna topología. No podría: son servicios públicos de
otras empresas, y ponerse a escanear infraestructura ajena no es algo que se
haga.

Lo que sí es real en ese diagrama es el estado de cada nodo, que sale de las
comprobaciones que el scheduler ha hecho de verdad. Si un puerto
está caído o inestable, se marca con su color y su símbolo.

La vista está ahí porque agrupar servicios por segmento y ver de un vistazo qué
parte de la red está tocada es una forma útil de mirar un panel, y porque quería
enseñar que entiendo el concepto. Pero es una ilustración, no un
descubrimiento.

## Cómo está montado

Es un monorepo con pnpm workspaces:

```
apps/api     backend NestJS + Prisma + PostgreSQL
apps/web     frontend Next.js (App Router), con CSS y SVG propios
apps/agent   la sonda que se instala en otros sitios
packages/checks         las comprobaciones, que ejecutan el servidor y el agente
packages/shared-types   tipos que comparten todos
```

Elegí monorepo en lugar de dos repos separados sobre todo por
`shared-types`. El backend y el frontend se pasan las mismas formas de datos
—`CheckType`, `MonitoredService`, `CheckResult`— y tenerlas en un paquete del
workspace evita el clásico baile de duplicar interfaces y que se desincronicen
sin que te enteres hasta que algo peta en producción.

Cada tipo de comprobación es una estrategia con la misma interfaz
(`CheckStrategy`), y `CheckRunner` elige cuál usar según el campo `type` del
servicio. Viven en `packages/checks` porque las ejecutan tanto el servidor como
el agente: si cada uno tuviera las suyas, sus votos no serían comparables. El
scheduler es un único intervalo de `@nestjs/schedule` que lee los servicios
activos, lanza todos los checks en paralelo y entrega la ronda.

El frontend son server components que consumen la API directamente. No hay
llamadas desde el navegador, así que tampoco hay CORS que configurar.

## El modelo de datos

Estas son las tablas:

`MonitoredService` es cada cosa que se vigila. `CheckResult` es cada
comprobación individual, con su timestamp, su latencia, si fue bien y el
mensaje de error si fue mal.

`HourlyStat` es un agregado por servicio, sonda y hora: cuántos checks hubo, cuántos
salieron bien y la latencia media. Existe porque calcular un uptime del último
mes contando filas de `CheckResult` significa recorrer unas 8.600 filas por
servicio, y eso en cada carga del panel. Con el agregado, la misma consulta
toca unas 720 filas y va sobre un índice de `(serviceId, hourBucket)`.

La media de latencia se actualiza de forma incremental cada vez que entra un
check, en la misma transacción que inserta el `CheckResult`. Tiene un detalle
que me costó ver: el divisor no puede ser el número total de comprobaciones,
sino solo las que llegaron a medir algo. Un timeout entra en `totalChecks`
pero no tiene latencia, y si lo dejas en el denominador va tirando la media
hacia abajo aunque ninguna de las respuestas reales haya ido más lenta. Por eso
hay una columna aparte, `latencyChecks`, que es la que se usa para promediar.

`CheckResult` es la única tabla con el mensaje de error concreto de cada fallo.
De ella salen las últimas comprobaciones de cada servicio y los informes de las
caídas, pero no se consulta para nada que tenga que agregar mucho histórico.

Con el servidor despierto entran unas 6.000 filas al día por sonda, y el plan
gratuito de Neon se queda en 0,5 GB. Así que una vez al día se borran las de más
de 90 días, menos las que van desde un día antes de cada caída hasta un día
después: esas se quedan para que su informe siga entero. La disponibilidad y las
gráficas no se enteran, porque salen de `HourlyStat`, que no se borra.

`Probe` es cada punto de medida, y `Vote` lo último que cada sonda ha visto de
cada servicio. `Vote` se podría deducir de `CheckResult`, pero esa tabla es
enorme y el consenso se consulta en cada carga del panel.

`Slowdown` son los tramos en los que un servicio iba mucho más lento de lo
normal. Va aparte de `Incident` porque no resta disponibilidad.

`Incident` no la escribe nadie a mano: la mantiene `IncidentsService` a partir
de lo que decide el consenso
(ver "Incidentes y alertas" más arriba). Un incidente sin `resolvedAt` es uno
que sigue abierto ahora mismo.

## Cómo lo hice

Dirigiendo a una IA, Claude, que por eso figura como coautor en los commits.

- **Lo que decidí yo.** Qué tenía que distinguir el panel: un DNS que no resuelve, un puerto
  que no conecta y un certificado que caduca son averías distintas, y eso lo sé de trabajar en
  soporte de redes. También medir con TCP en vez de ping, que una sola sonda no baste para dar
  algo por caído y que cada servicio se compare con su propio histórico.
- **Lo que hizo la IA.** Proponer soluciones y escribir la mayor parte del código.
- **Cómo lo comprobé.** Reviso cada cambio: si no entiendo por qué está una línea, no se sube.
  Además están los [tests](#tests), que corren en cada push, y los fallos que salieron con el
  panel en marcha: Gmail aparecía siempre caído, y era Render, que bloquea ese puerto en su
  plan gratuito.

## Ponerlo en marcha en local

Hace falta Node 20 o superior, pnpm 10 y Docker para levantar el Postgres.

```bash
pnpm install
```

El backend necesita una base de datos antes de arrancar:

```bash
cd apps/api
docker compose up -d          # Postgres en el 5432
cp .env.example .env
pnpm prisma:migrate           # aplica las migraciones
pnpm prisma:seed              # mete los 21 servicios
```

El seed usa upsert por nombre, así que se puede volver a ejecutar sin
duplicar nada.

Ya desde la raíz del repo, en dos terminales:

```bash
pnpm dev:api    # http://localhost:3001
pnpm dev:web    # http://localhost:3000
```

El primer ciclo de comprobaciones se lanza nada más arrancar la API, sin
esperar al intervalo, para no quedarte mirando un panel vacío cinco minutos.
Aun así, la gráfica de latencia necesita al menos dos horas distintas de
histórico para dibujar una curva; hasta entonces enseña la lectura que tenga y
lo dice.

Para desarrollar sin esperas, `CHECK_INTERVAL_MS=15000` en el `.env` va bien.

## Variables de entorno

En `apps/api`:

| Variable | Por defecto | Para qué |
|---|---|---|
| `DATABASE_URL` | — | Cadena de conexión a PostgreSQL. Obligatoria. En Neon, la que lleva pooler |
| `DIRECT_URL` | `DATABASE_URL` | Cadena sin pooler, solo para `prisma migrate deploy`. En local se omite |
| `PORT` | `3000` | Puerto del backend. El `.env.example` lo pone en `3001` para no chocar con Next |
| `CHECK_INTERVAL_MS` | `300000` | Cada cuánto se lanza la ronda de comprobaciones |
| `AGENT_HEARTBEAT_MS` | `3600000` | Cada cuánto dan señales los agentes si no hay novedades |
| `CENTRAL_PROBE_LOCATION` | — | Opcional. Ubicación del servidor en la página de sondas |
| `ALERT_WEBHOOK_URL` | — | Opcional. Webhook de Discord/Slack para avisos de caída/recuperación |
| `SEED_SECRET` | — | Opcional en local. Protege todo lo que cuelga de `/admin` (cabecera `Authorization: Bearer …`); en Render lo genera el blueprint |

En `apps/web`:

| Variable | Por defecto | Para qué |
|---|---|---|
| `NETPULSE_API_URL` | `http://localhost:3001` | Dónde vive la API. Se lee en servidor, no se expone al navegador |

## La API

Lo público es de solo lectura. La lista de servicios es fija y se siembra con el
seed, así que no hay nada que crear desde fuera. Lo que escribe (las sondas y la
administración) va con credenciales y está más abajo.

| Endpoint | Qué devuelve |
|---|---|
| `GET /services` | Los servicios monitorizados |
| `GET /services/:id` | Uno concreto |
| `GET /services/:id/status` | La última comprobación |
| `GET /services/:id/uptime?hours=24` | Disponibilidad agregada de la ventana |
| `GET /services/:id/history?hours=24` | Serie horaria para la gráfica |
| `GET /services/:id/checks?limit=20` | Últimas comprobaciones en crudo, con errores |
| `GET /services/:id/history.csv?hours=24` | El histórico horario, como CSV descargable |
| `GET /services/:id/incidents?limit=20` | Incidentes (caídas) de ese servicio |
| `GET /services/:id/probes?hours=24` | Cómo ve ese servicio cada sonda, y qué decide el consenso |
| `GET /probes` | Las sondas y su estado |
| `GET /services/:id/slowdowns?limit=20` | Ralentizaciones de ese servicio |
| `GET /slowdowns/recent?limit=20` | Las ralentizaciones más recientes de todos los servicios |
| `GET /incidents/:id` | El informe de una caída: línea de tiempo por sonda, errores y coincidencias |
| `GET /incidents/recent?limit=20` | Los incidentes más recientes de todos los servicios |

`hours` admite hasta 720 (30 días) y `limit` hasta 100; por encima de eso se
recorta. Si el id no existe, 404.

Con credenciales:

| Endpoint | Credencial | Qué hace |
|---|---|---|
| `GET /agent/config` | Token de sonda | Qué tiene que comprobar el agente y cada cuánto |
| `POST /agent/rounds` | Token de sonda | Entrega rondas de comprobaciones |
| `POST /admin/probes` | `SEED_SECRET` | Da de alta una sonda y devuelve su token, una sola vez |
| `DELETE /admin/probes/:id` | `SEED_SECRET` | Revoca una sonda. Su histórico se conserva |
| `POST /admin/seed` | `SEED_SECRET` | Vuelve a sembrar el catálogo |

`POST /admin/seed` vuelve a sembrar el catálogo de servicios. Existe
porque el plan free de Render no da acceso a Shell ni a Jobs, así que es la
única forma de sembrar la base de datos de producción sin salir de la red
interna de Render (ver "Despliegue" más abajo).

El secreto va en la cabecera `Authorization`, nunca en la URL ni en el cuerpo:
una query string acaba en los logs del servidor, en la cabecera `Referer` y en
el historial del navegador.

```bash
curl -X POST https://<tu-servicio>.onrender.com/admin/seed \
  -H "Authorization: Bearer <SEED_SECRET>"
```

Respuestas: `200` con `{"seeded":N}` si el secreto es correcto, `401` si falta
o no coincide, y `503` si el servicio se ha desplegado sin `SEED_SECRET`
—prefiere fallar a quedarse abierto. Aunque el secreto sea correcto, el
endpoint **no acepta datos del cliente**: siembra el catálogo fijo de
`seed-data.ts`, así que no hay forma de dar de alta un `target` arbitrario.

## Sobre el panel

El panel tiene seis pantallas: el listado de servicios, el detalle de cada
uno, la topología, las sondas, el informe de cada caída y una página de estado
(`/status`) pensada para compartir, cuya cabecera cambia a ámbar o rojo según
cómo estén las cosas. En las listas, lo que falla sale siempre primero.

Lo primero que se ve es el frontal de un switch, con un puerto RJ45 por servicio
agrupados por protocolo. Con el cable puesto, responde; con el puerto vacío y el
LED en rojo, está caído. El LED de la derecha parpadea como el de actividad de un
switch real, y más despacio cuanta más latencia tiene el servicio. Al señalar un
puerto, o llegar con el tabulador, la pantalla enseña sus datos. Si tanto
parpadeo molesta, debajo hay un botón para parar los LED, y el navegador se
acuerda.

Más abajo, "Qué pasa en cada ronda" cuenta en cuatro pasos el camino de una
comprobación, desde que se mide hasta que sale el aviso. Está para que quien
llega sin haber leído este README entienda qué está mirando.

Los huecos también se dibujan. En el plan gratuito de Render el backend se
duerme cuando no entra nadie, así que hay horas sin una sola medición. Unir
los puntos por encima del hueco quedaría más bonito, pero sería inventarse
datos: en las gráficas queda el hueco y en las
tiras de disponibilidad queda una raya fina.

En el detalle de cada servicio hay además un diagrama de lo que se envía y se
recibe en esa comprobación, distinto para cada protocolo. Si la última falló,
enseña el error de verdad y no los pasos que no llegaron a ocurrir.

La topología es un rack: el router arriba y un switch por VLAN, cada uno con su
latiguillo de un color. Cada switch lleva su pantallita, con cuántos servicios
responden y la latencia mediana. En tableta y móvil van uno debajo de otro.

El botón "Descargar histórico en CSV" baja el histórico por horas del rango
elegido. Como la URL del backend no se expone al navegador, lo sirve un route
handler de Next.js que hace de proxy.

### En el móvil y en un monitor grande

He repasado todas las pantallas en once anchos, de 320 a 1920 píxeles, en claro y
en oscuro. Ninguna se desplaza de lado, y en cada tamaño cambia lo que hace falta:

- **El listado** pasa de cinco columnas con cabecera a filas de dos líneas. Lo
  decide el hueco que tiene la lista, no el ancho de la ventana (es una
  *container query*).
- **Las tablas** de sondas y de comprobaciones se convierten en fichas, con el
  nombre de cada dato al lado donde hace falta. Antes se cortaban por la
  derecha.
- **El switch** enseña todos los puertos en dos filas desde 768 píxeles. En el
  móvil van de cuatro en cuatro, para poder acertar con el dedo.
- **En pantallas anchas** el contenido se estira hasta 1664 píxeles, pero los
  párrafos no: una línea larguísima no hay quien la lea.

Al cambiar de página el contenido se funde y la cabecera se queda quieta (*view
transitions*). El cable de "Qué pasa en cada ronda" se va tendiendo según bajas,
solo con CSS; si el navegador no sabe hacerlo, aparece ya puesto.

Para contrastar estas decisiones usé las guías de
[Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance), del
equipo de Chrome.

### El aspecto

Todo sale de un armario de comunicaciones: chapa pintada, etiquetas de
rotuladora, cables de colores, una pantalla de caracteres y gráficas en verde
como las de MRTG. Los LED usan los colores que tendrían en un equipo de verdad:
verde, ámbar y rojo.

El estado no se comunica nunca solo con color, que verde y rojo son justo los dos
que más gente confunde. Cada uno tiene su silueta
(disco, reloj de arena, triángulo, aspa) y su texto, en las tiras un fallo es también más alto
que lo que va bien, y la gráfica del detalle tiene debajo los mismos datos en
tabla. Un valor que solo se lee pasando el ratón es un valor que hay gente que
no va a poder leer.

Los tres colores de estado están comprobados con un script en cada uno de los
tres fondos donde aparecen (el petróleo, el claro y el oscuro), simulando
protanopia, deuteranopia y tritanopia. El peor par queda en ΔE 9,1, por encima
del mínimo de 8, y todos pasan de 3:1 de contraste con su fondo.

La tipografía es Saira, que recuerda a la serigrafía de los equipos de red, con
IBM Plex Mono para la pantalla y las direcciones. Hay tema claro y oscuro; por defecto sigue al del sistema y se
puede cambiar desde la cabecera. Las animaciones se apagan si tienes activado
"reducir movimiento".

## Tests

```bash
pnpm test                                 # todo menos lo que necesita base de datos

createdb netpulse_test                    # una aparte: estos tests borran datos
export DATABASE_URL=postgresql://netpulse:netpulse@localhost:5432/netpulse_test
pnpm --filter @netpulse/api prisma:migrate
pnpm --filter @netpulse/api test:e2e
```

Están centrados en las zonas donde un fallo pasaría desapercibido a simple
vista: las comprobaciones, los agregados, el consenso y la entrega de rondas.

Las estrategias van con `fetch`, `dns.Resolver` y `net.Socket` mockeados
—no salen a internet de verdad al testear—, y cubren tanto el parseo del
target (`host:puerto`, `hostname@resolverIP`, incluida una IP como host) como
los casos de fallo: timeout, conexión rechazada, DNS que no resuelve, un 500
que sí llegó a responder frente a un error de red que no llegó a nada.

El agregado de `HourlyStat` tiene su aritmética sacada a una función pura,
`accumulateHourlyStat`, justo para poder testearla sin levantar una base de
datos. Uno de esos tests reproduce literalmente el bug que se coló la primera
vez: una secuencia `100, 200, timeout, 300` tiene que dar de media 200, no
187.5.

La entrega de rondas y los incidentes van contra un Postgres de verdad, porque
lo que garantizan (que nada se cuente dos veces, que dos rondas simultáneas no
abran dos incidentes) lo garantiza la base de datos: con mocks solo estaría
comprobando el mock. Para fiarme de esos tests quité los cerrojos a propósito, y
fallan los que tienen que fallar.

El agente se prueba con un reloj simulado: una hora de silencio, un servidor
caído o un reinicio a medias se comprueban en milisegundos.

Todo esto corre en GitHub Actions en cada push, junto con el lint, el build de
Cloudflare, las migraciones desde cero y la imagen Docker del agente.

## Despliegue

El backend va a Render y el frontend a Cloudflare Workers, cada uno por su
lado. La razón de que sean dos sitios distintos y no todo junto es que el
backend necesita seguir vivo entre peticiones —tiene un scheduler corriendo
dentro— y eso pide un proceso persistente, mientras que el frontend es un
montón de páginas que se sirven bajo demanda y encajan bien en el borde.

El backend no podría irse a Workers aunque quisiéramos: además del scheduler,
los checks TCP, TLS y NTP abren sockets crudos —UDP en el caso de NTP— que el
runtime de Workers no ofrece.

### Base de datos (Neon)

La base de datos está en [Neon](https://neon.com) y **no** en Render, por una
razón aprendida a base de perderla: el Postgres gratuito de Render caduca a
los 30 días y se lleva los datos con él. Pasó, y se llevó por delante el
histórico entero. El plan gratuito de Neon no caduca por antigüedad.

Neon da dos cadenas de conexión, y **no son intercambiables**:

| Variable | Cadena | Para qué |
|---|---|---|
| `DATABASE_URL` | con pooler (el host lleva `-pooler`) | la aplicación en marcha |
| `DIRECT_URL` | sin pooler | solo `prisma migrate deploy` |

Las migraciones tienen que ir por la cadena directa. El pooler de Neon es
pgBouncer en modo transacción: devuelve la conexión al pool en cuanto termina
cada transacción, y una migración necesita estado de sesión —locks de aviso,
DDL transaccional—, así que por el pooler falla. Quien reparte cada cadena a
su sitio es `apps/api/prisma.config.ts`, que solo lo lee el CLI de Prisma; la
aplicación abre su propia conexión aparte en `PrismaService`. En local no hay
pooler, así que basta con `DATABASE_URL` y `DIRECT_URL` se puede omitir.

Ambas cadenas terminan en `?sslmode=require`.

### Backend (Render)

Hay un `render.yaml` en la raíz que describe el servicio:

1. En Render, "New +" → "Blueprint", y apuntar al repo en la rama `main`.
   Render lee `render.yaml` y propone crear `netpulse-api`.
2. Rellenar a mano, en Environment, las dos cadenas de Neon: `DATABASE_URL` y
   `DIRECT_URL`. Van marcadas como `sync: false` en el blueprint porque son
   secretos y no pueden vivir en el repo.
3. El build ya se encarga de instalar, compilar `shared-types`, aplicar las
   migraciones de Prisma y compilar el backend, en ese orden.
4. Sembrar el catálogo es cosa de una vez, con un `POST` al endpoint de
   sembrado. `SEED_SECRET` lo genera el propio blueprint —está en la pestaña
   Environment del servicio en Render—:

   ```bash
   curl -X POST https://<tu-servicio>.onrender.com/admin/seed \
     -H "Authorization: Bearer <SEED_SECRET>"
   ```

   El endpoint hace upsert por nombre, así que volver a llamarlo tras añadir
   servicios nuevos al catálogo es seguro. No hace falta Shell ni Jobs, que en
   el plan free de Render son de pago: por eso el sembrado va por un endpoint
   HTTP y no por un comando suelto. Al ser `POST` con el secreto en cabecera,
   no se puede lanzar desde la barra del navegador —esa es justamente la
   idea—: hace falta `curl` o cualquier cliente HTTP.

5. Opcional: para recibir alertas de caídas y recuperaciones en Discord o
   Slack, añadir `ALERT_WEBHOOK_URL` a mano en Environment con la URL del
   webhook entrante. Sin esto, NetPulse funciona igual; simplemente no avisa.

El plan `free` de Render duerme el servicio a los 15 minutos sin tráfico HTTP,
y con él el scheduler, así que el histórico se queda con huecos mientras
tanto. Para que esto sea un monitor de verdad y no un experimento de fin de
semana, el paso siguiente es subir `netpulse-api` a un plan de pago tipo
Starter, que no se duerme.

Ese reposo tiene un efecto útil de rebote: con la API dormida nadie consulta
la base de datos, así que Neon la suspende también —escala a cero a los 5
minutos de inactividad— y no se consumen las 100 CU-hora al mes del plan
gratuito. Las dos capas gratuitas duermen juntas.

Una consecuencia de tener `prisma migrate deploy` dentro del `buildCommand`:
si la base de datos no responde, el despliegue falla entero y tampoco se
pueden subir arreglos. Es el precio de no arrancar nunca con el esquema
desactualizado, y compensa, pero conviene saberlo cuando un deploy se queda
bloqueado sin motivo aparente.

### Frontend (Cloudflare Workers)

El frontend va a Cloudflare Workers mediante [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare),
el adaptador que convierte la salida de `next build` en un Worker. Hace falta
porque el panel **no es un sitio estático**: todas las páginas son server
components que consultan la API en cada petición, así que `wrangler deploy` a
secas no sabría qué desplegar.

La configuración vive en `apps/web/wrangler.jsonc`. Dos detalles que no son
opcionales:

- `compatibility_flags: ["nodejs_compat"]`, que exige el adaptador.
- `compatibility_date` **posterior a 2025-04-01**. Por debajo de esa fecha las
  variables declaradas en Wrangler no se vuelcan en `process.env`, y como
  `lib/api.ts` lee `process.env.NETPULSE_API_URL`, el panel arrancaría
  apuntando al fallback de `localhost` y no encontraría el backend nunca.

En el proyecto de Cloudflare, los comandos:

| Ajuste | Valor |
|---|---|
| Build command | `pnpm --filter @netpulse/web build:cf` |
| Deploy command | `pnpm --filter @netpulse/web exec wrangler deploy` |

El `pnpm --filter` no es cosmético: sitúa el directorio de trabajo en
`apps/web`. Ejecutar `wrangler deploy` en la raíz de un monorepo falla con
*"The Cloudflare application detection logic has been run in the root of a
workspace"*, porque Wrangler se niega a adivinar qué app del workspace
desplegar.

`NETPULSE_API_URL` va en `vars` dentro de `wrangler.jsonc` —no es un secreto,
es la URL pública de un backend de solo lectura— y se puede sobreescribir
desde el dashboard.

Para trabajar en local contra el runtime real de Workers:

```bash
pnpm --filter @netpulse/web build:cf     # next build + bundle de OpenNext
pnpm --filter @netpulse/web preview:cf   # lo sirve con workerd
```

No hace falta tocar CORS en ningún sitio. El frontend llama a la API desde
server components, no desde el navegador, así que esas peticiones nunca
cruzan de dominio desde el punto de vista de un navegador —van de servidor a
servidor.

Lo que sí toca el navegador es el primer visitante después de que Render haya
dormido el backend: esa petición tarda de más mientras la instancia arranca.
`lib/api.ts` ya cuenta con esto —reintenta una vez con un margen bastante
más generoso antes de rendirse— y si aun así no llega a tiempo, el panel
enseña un aviso en vez de un error pelado.

## Estado del proyecto

Desplegado y funcionando: backend en Render, frontend en Cloudflare Workers,
base de datos en Neon y el scheduler corriendo de verdad contra los servicios
públicos del catálogo.

Lo que falta:

- Una segunda sonda. De momento solo mide el servidor, desde Oregón, así que el
  voto todavía es suyo.
- Un plan de pago en Render, para que el servidor no se duerma y el histórico no
  tenga huecos.
