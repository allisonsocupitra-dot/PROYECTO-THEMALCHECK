# Documentación del Proyecto — ThermalCheck

Este directorio contiene la documentación funcional, no funcional, restricciones e historias de usuario actualizadas conforme al **estado real del proyecto instalado** (`fe/` en React + TypeScript + Vite, `be/` en Python + FastAPI + DJI Thermal SDK v1.4, y `bd/` en MySQL).

---

## Estructura de la documentación

- [Restricciones del Proyecto](./restricciones.md)
- **Requisitos Funcionales (`RFs/`)**
  - [Autenticación y Acceso](./RFs/autenticacion.md) (`RF001`, `RF002`, `RF014`)
  - [Gestión de Imágenes](./RFs/gestion-de-imagenes.md) (`RF003`, `RF005`, `RF012`)
  - [Análisis, Medición y Alertas](./RFs/analisis-y-alertas.md) (`RF004`, `RF006`, `RF007`)
  - [Reportes, Exportación y Gestión](./RFs/reportes-y-gestion.md) (`RF008`, `RF009`, `RF010`, `RF011`, `RF013`)
- **Requisitos No Funcionales (`RNFs/`)**
  - [Seguridad y Acceso](./RNFs/seguridad-y-acceso.md) (`RNF001`, `RNF007`)
  - [Rendimiento y Disponibilidad](./RNFs/rendimiento-y-disponibilidad.md) (`RNF002`, `RNF004`, `RNF005`, `RNF008`)
  - [Mantenibilidad y Compatibilidad](./RNFs/mantenibilidad-y-compatibilidad.md) (`RNF003`, `RNF006`)

---

## Resumen del estado de las Historias de Usuario (`HUs/`)

| ID | Título | Módulo | Prioridad | RF asociados | Estado actual | Archivo |
| --- | --- | --- | --- | --- | --- | --- |
| **HU-001** | Inicio de sesión seguro | Autenticación y Acceso | Alta | RF001 | Implementado | [HU-001](./HUs/HU-001_inicio_de_sesion_seguro.md) |
| **HU-002** | Recuperación de contraseña | Autenticación y Acceso | Alta | RF002 | Implementado (con observación técnica) | [HU-002](./HUs/HU-002_recuperacion_de_contrasena.md) |
| **HU-003** | Cierre de sesión | Autenticación y Acceso | Alta | RF014 | Implementado | [HU-003](./HUs/HU-003_cierre_de_sesion.md) |
| **HU-004** | Carga de imágenes y carpetas térmicas | Gestión de Imágenes | Alta | RF005, RF004 | Implementado | [HU-004](./HUs/HU-004_carga_de_imagenes_termicas.md) |
| **HU-005** | Visualización de imágenes térmicas | Gestión de Imágenes | Alta | RF003 | Implementado | [HU-005](./HUs/HU-005_visualizacion_de_imagenes.md) |
| **HU-006** | Cambio de paleta de color y rango térmico | Gestión de Imágenes | Media | RF012 | Implementado | [HU-006](./HUs/HU-006_cambio_de_paleta_de_color.md) |
| **HU-007** | Análisis automático de imágenes | Análisis y Medición | Alta | RF004 | Implementado | [HU-007](./HUs/HU-007_analisis_automatico_de_imagenes.md) |
| **HU-008** | Detección de anomalías térmicas | Análisis y Alertas | Alta | RF006 | Implementado | [HU-008](./HUs/HU-008_deteccion_de_anomalias_termicas.md) |
| **HU-009** | Generación de alertas térmicas | Análisis y Alertas | Alta | RF007 | Pendiente | [HU-009](./HUs/HU-009_generacion_de_alertas.md) |
| **HU-010** | Generación de reportes PDF | Reportes | Alta | RF008 | Implementado | [HU-010](./HUs/HU-010_generacion_de_reportes.md) |
| **HU-011** | Consulta de historial de análisis y reportes | Reportes | Media | RF009, RF010 | Parcialmente Implementado | [HU-011](./HUs/HU-011_consulta_de_historial_de_analisis.md) |
| **HU-012** | Exportación de resultados | Reportes | Media | RF011 | Implementado | [HU-012](./HUs/HU-012_exportacion_de_resultados.md) |
| **HU-013** | Herramientas del visor térmico | Visor térmico | Alta | RF003, RF012 | Implementado | [HU-013](./HUs/HU-013_herramientas_del_visor_termico.md) |
