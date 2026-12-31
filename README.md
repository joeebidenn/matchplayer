# MatchPlayer · 1.0.0

PWA de visualización multimedia local. No requiere dependencias ni sube los archivos a un servidor.

## Probar

1. Extrae el ZIP.
2. Abre `index.html` en Chrome, Edge o Firefox para probar la aplicación directamente.
3. Arrastra imágenes y videos desde el explorador. También puedes seleccionar varios desde la pantalla vacía.
4. Pasa el puntero sobre un elemento para ver sus controles. Arrastra desde el asa superior izquierda para reordenar. Cierra con ×.
5. Para agregar archivos sin arrastrarlos, usa Ctrl+O (Cmd+O en macOS).

Para instalar como PWA y utilizar el caché offline, sirve la carpeta por localhost o HTTPS. Por ejemplo, si tienes Python:

```bash
python -m http.server 8080
```

Entra a http://localhost:8080 y usa la opción de instalación del navegador si está disponible. En Windows también puedes usar `py -m http.server 8080`. Para GitHub Pages, publica la carpeta del proyecto (incluye .nojekyll).

## Comportamiento

- Una sola fila, ancho equitativo descontando gaps; máximo 10 elementos.
- Los archivos válidos se agregan a la derecha; los que superen el máximo o no estén admitidos se ignoran. Duplicados permitidos.
- Videos con reproducción automática silenciada y en bucle; controles propios de pausa/reproducción, silencio, volumen y progreso. El volumen inicial es 20%; se conserva al silenciar y recuperar el sonido.
- El reordenamiento usa el asa y cambia únicamente el orden visual CSS, sin reconstruir los reproductores. Escape cancela el movimiento. Con el asa enfocada, flechas izquierda/derecha permiten reordenar.
- Controles flotantes visibles al pasar el puntero; en táctil, toca un elemento para mostrar los controles.
- Modo inicial Fill (cover): ocupa todo el contenedor manteniendo la proporción; puede recortar los bordes.
- Rueda del mouse sobre el MediaBox: zoom independiente de 60% a 500%, en incrementos de 10 puntos porcentuales, alrededor del puntero. El anclaje se ajusta cuando alcanza un límite.
- Arrastra la superficie multimedia con el botón izquierdo para desplazarla cuando excede el viewport. El contenido menor al contenedor queda centrado en ese eje.
- El control flotante ↺ muestra el zoom actual y restablece la escala y el centrado originales.
- Controles flotantes − / ×N / +: cambian el peso horizontal global de cada MediaBox. Los pesos comienzan en 1. Los botones saltan al entero siguiente/anterior (1.5 → 2 o 1), con mínimo excepcional de 0.1. La precisión decimal de 0.1 corresponde al ajuste manual del separador. 2:1:1:1 da 40%, 20%, 20%, 20% del espacio descontando gaps.
- Arrastra el separador entre dos MediaBox para redistribuir el ancho: el MediaBox que crece recibe espacio proporcionalmente de todos los elementos del lado contrario, respetando mínimos y conservando la suma de pesos. Escape cancela. Con el separador enfocado, flechas izquierda/derecha ajustan el reparto.
- Los cambios de peso, tamaño y orden conservan el reproductor y el zoom; el punto visual central se conserva en lo posible y se limita a los bordes disponibles.
- Pan y zoom afectan exclusivamente a la MediaLayer. La capa de dibujo y los controles conservan sus propias coordenadas.
- El lápiz flotante a la izquierda activa el modo dibujo de ese MediaBox: oculta los controles multimedia, conserva la reproducción y permite dibujar líneas, flechas, círculos o trazos a mano alzada arrastrando sobre la superficie. El botón ✓ regresa al modo normal sin eliminar las anotaciones.
- La barra de dibujo ofrece colores rápidos y personalizados, grosor (1–20 px, inicialmente 3 px) y Clean para borrar todos los trazos del MediaBox. Cambiar las herramientas solo afecta trazos nuevos.
- Selección (↖): pulsa sobre una anotación y arrástrala; funciona con las cuatro herramientas. Pulsar en vacío deselecciona.
- Ctrl+Z / Cmd+Z o botón ↶: deshace una creación, movimiento o Clean del MediaBox seleccionado y activo en modo dibujo. Al salir del modo dibujo se vacía su historial, pero se conservan sus anotaciones, que se pueden mover en una sesión posterior.
- Arrastra el asa superior de la barra de dibujo para desplazarla dentro del MediaBox. Recuerda su posición relativa y se ajusta al redimensionar. El grosor y el selector de color se conservan.
- Los trazos libres se suavizan con curvas cuadráticas; la punta de la flecha acompaña el grosor del trazo.
- Los trazos se guardan temporalmente como geometrías relativas al contenedor, con grosor constante en píxeles CSS y círculos siempre circulares. Se redibujan al redimensionar. Al cerrar el MediaBox desaparecen sus anotaciones. No se guardan al cerrar o recargar la app.
- Mientras el dibujo está activo se suspenden pan y zoom de ese MediaBox, pero no la carga global de archivos ni la interacción con los demás.
- Sin persistencia de archivos, dibujos ni estados multimedia. Solo las preferencias generales se guardan en localStorage; el service worker guarda los recursos de la aplicación.
- Un archivo con extensión permitida pero que el navegador no puede decodificar se retira al detectar el error. Los códecs y la cantidad de videos decodificables dependen del dispositivo y navegador.

## Configuración y arquitectura

`js/config.js`: máximo, extensiones, gap, valores iniciales de video, ajuste visual, configuración de zoom, pesos, volumen y dibujo. `defaultFit` acepta contain, cover o fill, correspondientes a Fit, Fill y Stretch.

`MediaBox` es un contenedor estable con BaseLayer, MediaLayer, DrawingLayer (canvas de anotación independiente) y UILayer. `MediaViewerFactory` selecciona ImageViewer o VideoViewer; ambos usan el motor nativo del navegador. `MediaBoxManager` administra instancias y `LayoutManager` su orden y distribución. `FileDropHandler` recibe archivos globalmente.

`PanZoomGeometry` y `PanZoomController` comparten la lógica de transformación de imagen y video. `DrawingController` y `DrawingGeometry` gestionan las anotaciones sin transformar el canvas.

PDF, distribución en varias filas y controles avanzados quedan fuera de esta versión.


## Configuración (v5)

- Ctrl+Alt+S abre la configuración en otra pestaña o ventana. En modo PWA instalado se solicita una ventana compacta de 560 × 700 px; el navegador decide su apariencia y ubicación. En la pantalla inicial también puedes pulsar el texto del atajo.
- Guardar valida y aplica las preferencias sin reconstruir los MediaBox. Cancelar restaura la última configuración guardada; Restablecer prepara valores de fábrica que deben confirmarse con Guardar.
- Tema claro, oscuro o sistema; idioma español, inglés o sistema (respaldo inglés). Ambos se actualizan inmediatamente. Las traducciones están en i18n/es.js e i18n/en.js. Los iconos de instalación siguen en icons/; los símbolos de controles están en sus componentes JS.
- Las extensiones y el máximo de elementos se aplican a las cargas futuras; el gap cambia en directo. Los valores iniciales multimedia y dibujo se aplican a nuevas instancias. Los límites de zoom rigen en la próxima operación. Los pesos existentes no se fuerzan al cambiar el mínimo.
- Usa localhost o HTTPS para probar la PWA y la persistencia con mayor fiabilidad. En file:// se usa postMessage entre ventanas como alternativa a BroadcastChannel; el almacenamiento depende del navegador. Si no puede persistir las preferencias, se aplican en memoria y se avisa en la ventana secundaria.
- Ningún archivo multimedia ni dibujo se transmite entre ventanas. Si se bloquean las ventanas emergentes, habilítalas para la aplicación o utiliza el botón de configuración de la pantalla vacía.


## Versión 1.0.0

El número de versión se edita en `js/version.js` (única fuente de la versión que muestran la pantalla inicial y configuración, y del nombre del caché del service worker). Tras cambiarlo, publica todos los archivos y permite que el navegador active el service worker actualizado; vuelve a cargar la aplicación si fuera necesario. El identificador de consulta de los recursos queda como etiqueta de publicación 1.0.0; el caché cambia con APP_VERSION y precarga los recursos con recarga de HTTP.

### Bucle A-B

- El botón ↻ junto al tiempo de reproducción activa o desactiva el bucle de segmento individual.
- Al activar por primera vez, A = 0 y B = duración del video; arrastra los marcadores A/B de la barra superior para definir los límites. Los marcadores también admiten flechas del teclado (Shift para pasos de 1 s) e Inicio/Fin.
- La duración mínima es 1 segundo de fábrica, editable en Multimedia; clips más cortos conservan su duración completa.
- El cursor de reproducción se limita al segmento activo. Si queda fuera al cambiar los límites, vuelve a A. Desactivar oculta la barra y recupera el bucle normal configurado, manteniendo A y B para reactivar.
- La precisión depende del motor del navegador y la decodificación; no se garantiza un bucle sin saltos ni precisión exacta de fotograma.
- El bucle sigue activo cuando los controles flotantes se ocultan. Los límites no se guardan al cerrar el MediaBox. Las preferencias anteriores se conservan mediante migración de la nueva opción.

## MediaColumn (entrega v1)

- Cada columna tiene uno o dos MediaBox (imagen o video). La altura se reparte 50/50, descontando el gap vertical. El peso horizontal y los separadores proporcionales operan por columna.
- Un archivo externo soltado normalmente entra en una columna independiente. Mantén un archivo sobre la parte interior de una columna con un solo elemento durante 3 segundos (configurable); selecciona la zona superior o inferior para agrupar, o la central para cargar normalmente. Las cargas múltiples siempre crean columnas independientes.
- Arrastra el asa individual para reordenar o separar en una columna nueva. Las franjas laterales de las columnas permiten insertar antes/después; una línea marca la inserción. Mantén sobre otra columna de un solo elemento para agrupar. Arrastra verticalmente entre las mitades de la misma columna para intercambiar sus posiciones.
- El botón ▤ aparece cuando hay dos elementos y mueve la columna completa. Las flechas izquierda/derecha en las asas permiten mover; arriba/abajo en el asa individual intercambian posiciones dentro de la columna. Esc cancela un arrastre interno.
- Distribución: activar/desactivar agrupación y configurar espera (0.5–10 s). Desactivar impide nuevas agrupaciones sin romper las existentes. El límite de elementos cuenta MediaBox, no columnas.
- La estructura usa columnas lógicas y una cuadrícula plana para no desmontar ni cambiar de padre los elementos multimedia. Los dibujos siguen siendo relativos al MediaBox. La geometría puede reajustarse al cambiar sus dimensiones.
- La versión interna se conserva; actualiza manualmente js/version.js antes de publicar e instalar la nueva caché. Los SVG del branding también se guardan para uso sin conexión.
