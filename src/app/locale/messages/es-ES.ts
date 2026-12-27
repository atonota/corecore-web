import { MACHINE_DRAFT, type DraftCatalog } from './review';

/**
 * Spanish draft catalogue (CW-P50). Formal address: `usted`.
 * The agent wrote the text as a draft. No translation service was called.
 * Product names such as `AI Studio` are not translated.
 */
export const esES: DraftCatalog = {
  review: MACHINE_DRAFT,
  messages: {
    'aiStudio.notConnected.body':
      'Este panel aún no está conectado a la pasarela de modelos. Por eso el asistente no puede responder.',
    'aiStudio.notConnected.next':
      'Cuando se configure la conexión, el chat se abrirá en esta página.',
    'aiStudio.notConnected.title': 'AI Studio no está conectado',
    'controls.dropdown.noResults': 'No hay resultados.',
    'controls.dropdown.searchLabel': 'Buscar en el menú',
    'controls.switch.status.off': 'Desactivado',
    'controls.switch.status.on': 'Activado',
    'demo.idempotency.changeElsewhere.action': 'Cambiar en otra pestaña',
    'demo.idempotency.create.action': 'Abrir incidencia',
    'demo.idempotency.create.title': 'Abra una incidencia de soporte',
    'demo.idempotency.requestCount': 'Solicitudes enviadas: {count}',
    'demo.idempotency.title': 'Incidencia de soporte',
    'demo.idempotency.update.action': 'Guardar',
    'demo.idempotency.update.title': 'Edite la incidencia de soporte',
    'genui.choices.label': 'Sugerencias',
    'genui.json.unknownBlock':
      'No se ha reconocido este bloque. Se muestran los datos sin procesar.',
    'genui.kpis.label': 'Indicadores',
    'genui.source.title': 'Fuente',
    'genui.table.rowCount': '{count, plural, one {# fila} other {# filas}}',
    'localeDemo.amount': 'Importe',
    'localeDemo.closes': 'Cierre',
    'localeDemo.distance': 'Distancia por carretera',
    'localeDemo.draft': 'Borrador',
    'localeDemo.due': 'Día de vencimiento',
    'localeDemo.intl': 'Idioma de formato',
    'localeDemo.intro':
      'Si usted cambia el idioma, solo cambian las palabras. El importe y su borrador se mantienen.',
    'localeDemo.language': 'Idioma',
    'localeDemo.title': 'Resumen de la oferta',
    'tourDemo.form.label': 'Formulario de vacaciones',
    'tourDemo.form.reason': 'Motivo',
    'tourDemo.form.save': 'Guardar',
    'tourDemo.step.intro.body':
      '¿Quiere escribir una solicitud de vacaciones? Este breve recorrido le muestra cómo hacerlo.',
    'tourDemo.step.intro.title': 'Bienvenido',
    'tourDemo.step.reason.body':
      'Escriba el motivo de sus vacaciones en este campo. Puede escribir mientras el recorrido está abierto.',
    'tourDemo.step.reason.title': 'Motivo',
    'tourDemo.step.save.body': 'Cuando termine, seleccione el botón Guardar.',
    'tourDemo.step.save.title': 'Guardar',
    'tourDemo.title': 'Demostración del recorrido',
  },
};
