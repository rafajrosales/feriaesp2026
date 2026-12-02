import React, { useState, useEffect, useSyncExternalStore } from 'react';
import { 
  getProgresoVirtual, 
  saveFichaAcademia,
  saveOficioCircular,
  registrarNuevoDocente,
  actualizarDocente,
  cambiarEstatusDocente,
  cambiarNivelAccesoDocente,
  eliminarDocente,
  cargarDocentesEnNube,
  cargarAccesosGoogleEnNube,
  subscribeDbStore,
  getDbStoreSnapshot,
  getSesionActiva
} from '../services/storage';
import {
  SpecialtyId,
  FichaAcademiaReq,
  OficioCircular,
  DocenteAutorizado,
  DocenteAcceso,
  Estudiante,
  ItemGaleriaAlumno,
  ReactivoExamen,
  EvaluacionVocacional,
  GRUPOS_PRIMER_SEMESTRE
} from '../types';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  isValidEmailDocIdClient,
  normalizeDocenteEmail
} from '../services/firebase';
import { parseEmbedMediaUrl } from '../utils/media';
import { FICHAS_ACADEMIA_DEFAULT } from '../data/mockData';
import { deriveVocationalMetrics } from '../utils/vocationalMetrics';
import { BackupAndResetModal } from './BackupAndResetModal';
import { VocationalResultDetails } from './VocationalResultDetails';
import { VocationalRadar } from './VocationalRadar';
import { 
  BarChart3, 
  FileText, 
  Users, 
  Download, 
  Printer, 
  Save, 
  RotateCcw, 
  Edit3,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  UserPlus,
  ShieldCheck,
  Lock,
  Trash2,
  Eye,
  EyeOff,
  Copy,
  Sparkles,
  X,
  Search,
  Check,
  Video,
  Plus,
  Film,
  Globe,
  Clock,
  RefreshCw
} from 'lucide-react';
import { MatriculaDashboard } from './MatriculaDashboard';

interface AcademicDirectionProps {
  isAdmin?: boolean;
  docenteAcceso?: DocenteAcceso | null;
}

export const AcademicDirection: React.FC<AcademicDirectionProps> = ({
  isAdmin: isAdminProp,
  docenteAcceso: docenteAccesoProp
}) => {
  const dbSnapshot = useSyncExternalStore(subscribeDbStore, getDbStoreSnapshot);
  const sesionActiva = getSesionActiva();
  const isPasswordReadOnlySession = Boolean(
    sesionActiva?.tipo === 'docente' && (sesionActiva.soloLectura || sesionActiva.docenteId)
  );
  const effectiveIsAdmin = !isPasswordReadOnlySession && (isAdminProp ?? dbSnapshot.isAdmin);
  const docenteDeSesion = sesionActiva?.docenteId
    ? dbSnapshot.docentes.find(d => d.id === sesionActiva.docenteId)
    : (sesionActiva?.tipo === 'docente'
        ? dbSnapshot.docentes.find(d => sesionActiva.nombre?.includes(d.nombre_completo))
        : null);

  const effectiveDocenteAcceso: DocenteAcceso | null = docenteAccesoProp ?? dbSnapshot.docenteAcceso ?? (
    docenteDeSesion ? {
      email: docenteDeSesion.correo_institucional,
      docente_id: docenteDeSesion.id,
      nombre_completo: docenteDeSesion.nombre_completo,
      academia: docenteDeSesion.academia,
      rol: docenteDeSesion.rol,
      nivel_acceso: docenteDeSesion.nivel_acceso,
      clave_acceso: docenteDeSesion.clave_acceso,
      estatus_autorizacion: docenteDeSesion.estatus_autorizacion
    } : null
  );

  const effectiveIsEditor = !isPasswordReadOnlySession && (
    effectiveIsAdmin || (effectiveDocenteAcceso?.nivel_acceso === 'editor')
  );

  const [subTab, setSubTab] = useState<'tablero' | 'ficha' | 'circular' | 'padron' | 'docentes' | 'accesos'>('tablero');
  const [selectedAcademia, setSelectedAcademia] = useState<SpecialtyId>('programacion');
  const [onDemandLoadError, setOnDemandLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!effectiveIsAdmin && (subTab === 'docentes' || subTab === 'accesos')) {
      setSubTab('tablero');
      return;
    }
    if (!effectiveIsAdmin) return;
    setOnDemandLoadError(null);
    if (subTab === 'docentes') {
      void cargarDocentesEnNube(false).then(res => {
        if (!res.success && res.error) setOnDemandLoadError(res.error);
      });
    } else if (subTab === 'accesos') {
      void cargarAccesosGoogleEnNube(false).then(res => {
        if (!res.success && res.error) setOnDemandLoadError(res.error);
      });
    }
  }, [effectiveIsAdmin, subTab]);
  
  // Drafts layered on top of reactive Firestore store
  const [fichasDrafts, setFichasDrafts] = useState<Partial<Record<SpecialtyId, FichaAcademiaReq>>>({});
  const [oficioDraft, setOficioDraft] = useState<OficioCircular | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [actionErrorNotice, setActionErrorNotice] = useState<string | null>(null);
  const [savingAction, setSavingAction] = useState<boolean>(false);

  // Inline confirmation states (replacing window.confirm)
  const [confirmDeleteReactivoIdx, setConfirmDeleteReactivoIdx] = useState<number | null>(null);
  const [confirmResetReactivos, setConfirmResetReactivos] = useState<boolean>(false);
  const [confirmDeleteDocenteId, setConfirmDeleteDocenteId] = useState<string | null>(null);

  // Filters for padrón estudiantil (Turno Único Matutino)
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGrupo, setFilterGrupo] = useState<string>('TODOS');
  const [filterTutor, setFilterTutor] = useState<string>('TODOS');

  // Filters for Google Access Log
  const [searchAccesos, setSearchAccesos] = useState('');
  const [filterAccesosOrigen, setFilterAccesosOrigen] = useState<'TODOS' | 'VERCEL' | 'AISTUDIO' | 'ADMIN'>('TODOS');

  // Docentes state & management
  const docentes = dbSnapshot.docentes;
  const [mostrarModalAltaDocente, setMostrarModalAltaDocente] = useState(false);
  const [searchDocente, setSearchDocente] = useState('');
  const [filterDocenteAcademia, setFilterDocenteAcademia] = useState<string>('TODAS');
  const [filterDocenteEstatus, setFilterDocenteEstatus] = useState<string>('TODOS');
  const [docenteClaveVisibleId, setDocenteClaveVisibleId] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);

  // Form state for new / edit docente registration
  const [editingDocenteId, setEditingDocenteId] = useState<string | null>(null);
  const [editingPreviousEmail, setEditingPreviousEmail] = useState<string | undefined>(undefined);
  const [editingFechaAlta, setEditingFechaAlta] = useState<string>('');
  const [editingRegistradoPor, setEditingRegistradoPor] = useState<string>('Administrador DGETI');
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoRfc, setNuevoRfc] = useState('');
  const [nuevoCorreo, setNuevoCorreo] = useState('');
  const [nuevaAcademia, setNuevaAcademia] = useState<SpecialtyId | 'general'>('programacion');
  const [nuevoRol, setNuevoRol] = useState<DocenteAutorizado['rol']>('Profesor Titular');
  const [nuevaClave, setNuevaClave] = useState('');
  const [nuevoEstatus, setNuevoEstatus] = useState<'AUTORIZADO' | 'PENDIENTE' | 'REVOCADO'>('AUTORIZADO');
  const [nuevoNivelAcceso, setNuevoNivelAcceso] = useState<'editor' | 'lector'>('lector');
  const [docenteFormError, setDocenteFormError] = useState<string | null>(null);
  const [docenteSuccessNotice, setDocenteSuccessNotice] = useState<string | null>(null);

  // Modal para Respaldar y Reiniciar Alumnos y Docentes
  const [mostrarModalRespaldo, setMostrarModalRespaldo] = useState(false);
  const [modoInicialRespaldo, setModoInicialRespaldo] = useState<'respaldar' | 'reiniciar' | 'restaurar'>('respaldar');

  // Reactivos CRUD state
  const [modalReactivoOpen, setModalReactivoOpen] = useState(false);
  const [editandoReactivoIndex, setEditandoReactivoIndex] = useState<number | null>(null);
  const [reactivoPregunta, setReactivoPregunta] = useState('');
  const [reactivoOpciones, setReactivoOpciones] = useState<string[]>(['', '', '']);
  const [reactivoCorrecta, setReactivoCorrecta] = useState<'a' | 'b' | 'c' | 'd'>('a');
  const [reactivoExplicacion, setReactivoExplicacion] = useState('');
  const [reactivoEsInformativo, setReactivoEsInformativo] = useState(false);
  const [reactivoError, setReactivoError] = useState<string | null>(null);

  const [alumnoInspeccionVocacional, setAlumnoInspeccionVocacional] = useState<{
    estudiante: Estudiante;
    evaluacion: EvaluacionVocacional | null;
  } | null>(null);

  const estudiantes = dbSnapshot.estudiantes;
  const currentFicha: FichaAcademiaReq = fichasDrafts[selectedAcademia] ?? dbSnapshot.fichas[selectedAcademia];
  const oficio: OficioCircular = oficioDraft ?? dbSnapshot.oficio;

  const setFichas = (updater: (prev: Record<string, FichaAcademiaReq>) => Record<string, FichaAcademiaReq>) => {
    const base = { ...dbSnapshot.fichas, ...fichasDrafts };
    const next = updater(base);
    if (next[selectedAcademia]) {
      setFichasDrafts(prev => ({ ...prev, [selectedAcademia]: next[selectedAcademia] }));
    }
  };

  const showSaved = (msg: string) => {
    setActionErrorNotice(null);
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const showError = (msg: string) => {
    setSavedNotice(null);
    setActionErrorNotice(msg);
  };

  const handleAbrirNuevoReactivo = () => {
    setEditandoReactivoIndex(null);
    setReactivoPregunta('');
    setReactivoOpciones(['', '', '', '']);
    setReactivoCorrecta('a');
    setReactivoEsInformativo(false);
    setReactivoExplicacion('');
    setReactivoError(null);
    setModalReactivoOpen(true);
  };

  const handleAbrirEditarReactivo = (idx: number) => {
    const r = currentFicha.banco_reactivos[idx];
    if (!r) return;
    setEditandoReactivoIndex(idx);
    setReactivoPregunta(r.pregunta);
    setReactivoOpciones(r.opciones.length >= 3 ? [...r.opciones] : [...r.opciones, '']);
    const c = r.correcta.toLowerCase();
    const isInfo = Boolean(r.es_informativa || c === 'na');
    setReactivoEsInformativo(isInfo);
    setReactivoCorrecta(c === 'b' ? 'b' : c === 'c' ? 'c' : c === 'd' ? 'd' : 'a');
    setReactivoExplicacion(r.explicacion || '');
    setReactivoError(null);
    setModalReactivoOpen(true);
  };

  const handleEliminarReactivoConfirmado = async (idx: number) => {
    setConfirmDeleteReactivoIdx(null);
    setSavingAction(true);
    const updatedReactivos = currentFicha.banco_reactivos.filter((_, i) => i !== idx);
    const updatedFicha: FichaAcademiaReq = {
      ...currentFicha,
      banco_reactivos: updatedReactivos
    };
    const res = await saveFichaAcademia(updatedFicha);
    setSavingAction(false);
    if (!res.success) {
      showError(res.error || 'No se pudo eliminar el reactivo en Firebase.');
      return;
    }
    setFichasDrafts(prev => {
      const next = { ...prev };
      delete next[selectedAcademia];
      return next;
    });
    showSaved(`Reactivo #${idx + 1} eliminado en Firebase correctamente.`);
  };

  const handleRestablecerReactivosConfirmado = async () => {
    setConfirmResetReactivos(false);
    setSavingAction(true);
    const reactivosDefault = FICHAS_ACADEMIA_DEFAULT[selectedAcademia]?.banco_reactivos || [];
    const updatedFicha: FichaAcademiaReq = {
      ...currentFicha,
      banco_reactivos: JSON.parse(JSON.stringify(reactivosDefault))
    };
    const res = await saveFichaAcademia(updatedFicha);
    setSavingAction(false);
    if (!res.success) {
      showError(res.error || 'No se pudieron restablecer los reactivos en Firebase.');
      return;
    }
    setFichasDrafts(prev => {
      const next = { ...prev };
      delete next[selectedAcademia];
      return next;
    });
    showSaved(`Reactivos oficiales de ${currentFicha.nombre_especialidad} restablecidos en Firebase.`);
  };

  const handleGuardarReactivoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReactivoError(null);

    const cleanPregunta = reactivoPregunta.trim();
    if (!cleanPregunta || cleanPregunta.length < 6) {
      setReactivoError('Por favor redacta la pregunta completa (mínimo 6 caracteres).');
      return;
    }

    const cleanOpciones = reactivoOpciones.map(o => o.trim()).filter(o => o.length > 0);
    if (cleanOpciones.length < 2) {
      setReactivoError('Debes ingresar al menos 2 opciones de respuesta válidas.');
      return;
    }

    const letraIdxMap: Record<string, number> = { a: 0, b: 1, c: 2, d: 3 };
    const correctIdx = letraIdxMap[reactivoCorrecta] ?? 0;
    if (!reactivoEsInformativo && correctIdx >= cleanOpciones.length) {
      setReactivoError(`La opción correcta seleccionada (${reactivoCorrecta.toUpperCase()}) no tiene texto. Selecciona una opción con contenido.`);
      return;
    }

    const existingItem = editandoReactivoIndex !== null ? currentFicha.banco_reactivos[editandoReactivoIndex] : undefined;
    const nuevoReactivo: ReactivoExamen = {
      ...(existingItem || {}),
      pregunta: cleanPregunta,
      opciones: cleanOpciones,
      correcta: reactivoEsInformativo ? 'na' : reactivoCorrecta,
      es_informativa: reactivoEsInformativo,
      explicacion: reactivoExplicacion.trim() || (
        reactivoEsInformativo
          ? 'Pregunta diagnóstica informativa (0 pts · No penaliza puntaje).'
          : `La opción correcta oficial es la (${reactivoCorrecta.toUpperCase()}).`
      )
    };

    const updatedReactivos = [...currentFicha.banco_reactivos];
    if (editandoReactivoIndex === null) {
      updatedReactivos.push(nuevoReactivo);
    } else {
      updatedReactivos[editandoReactivoIndex] = nuevoReactivo;
    }

    const updatedFicha: FichaAcademiaReq = {
      ...currentFicha,
      banco_reactivos: updatedReactivos
    };

    setSavingAction(true);
    const res = await saveFichaAcademia(updatedFicha);
    setSavingAction(false);
    if (!res.success) {
      setReactivoError(res.error || 'No se pudo guardar el reactivo en Firebase.');
      return;
    }

    setFichasDrafts(prev => {
      const next = { ...prev };
      delete next[selectedAcademia];
      return next;
    });
    setModalReactivoOpen(false);
    showSaved(editandoReactivoIndex === null ? '¡Nuevo reactivo guardado en Firebase!' : '¡Reactivo actualizado en Firebase!');
  };

  const handleDataChanged = () => {
    setFichasDrafts({});
    setOficioDraft(null);
    showSaved('¡Padrones y registros actualizados en la base única de Firebase!');
  };

  const handleAbrirNuevoDocente = () => {
    setEditingDocenteId(null);
    setEditingPreviousEmail(undefined);
    setEditingFechaAlta('');
    setEditingRegistradoPor('Administrador DGETI');
    setNuevoNombre('');
    setNuevoRfc('');
    setNuevoCorreo('');
    setNuevaAcademia('programacion');
    setNuevoRol('Profesor Titular');
    setNuevaClave('');
    setNuevoEstatus('AUTORIZADO');
    setNuevoNivelAcceso('lector');
    setDocenteFormError(null);
    setMostrarModalAltaDocente(true);
  };

  const handleAbrirEditarDocente = (docItem: DocenteAutorizado) => {
    setEditingDocenteId(docItem.id);
    setEditingPreviousEmail(docItem.correo_institucional);
    setEditingFechaAlta(docItem.fecha_alta);
    setEditingRegistradoPor(docItem.registrado_por || 'Administrador DGETI');
    setNuevoNombre(docItem.nombre_completo);
    setNuevoRfc(docItem.rfc);
    setNuevoCorreo(docItem.correo_institucional);
    setNuevaAcademia(docItem.academia);
    setNuevoRol(docItem.rol);
    setNuevaClave(docItem.clave_acceso);
    setNuevoEstatus(docItem.estatus_autorizacion);
    setNuevoNivelAcceso(docItem.nivel_acceso || 'lector');
    setDocenteFormError(null);
    setMostrarModalAltaDocente(true);
  };

  const handleRegistrarDocenteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDocenteFormError(null);

    if (!nuevoNombre.trim() || nuevoNombre.trim().length < 4) {
      setDocenteFormError('Por favor ingresa el nombre completo con apellidos del profesor.');
      return;
    }

    if (!nuevoRfc.trim() || nuevoRfc.trim().length < 10) {
      setDocenteFormError('Ingresa un RFC válido (mínimo 10 caracteres).');
      return;
    }

    const cleanCorreo = normalizeDocenteEmail(nuevoCorreo);
    if (!isValidEmailDocIdClient(cleanCorreo)) {
      setDocenteFormError('Ingresa un correo electrónico válido (Google/Gmail o institucional) para que el docente pueda acceder.');
      return;
    }

    if (!nuevaClave.trim() || nuevaClave.trim().length < 4) {
      setDocenteFormError('El folio administrativo interno debe tener al menos 4 caracteres.');
      return;
    }

    setSavingAction(true);
    const result = editingDocenteId
      ? await actualizarDocente(
          {
            id: editingDocenteId,
            nombre_completo: nuevoNombre.trim(),
            rfc: nuevoRfc.trim().toUpperCase(),
            correo_institucional: cleanCorreo,
            academia: nuevaAcademia,
            rol: nuevoRol,
            nivel_acceso: nuevoNivelAcceso,
            clave_acceso: nuevaClave.trim().toUpperCase(),
            estatus_autorizacion: nuevoEstatus,
            fecha_alta: editingFechaAlta || new Date().toISOString(),
            registrado_por: editingRegistradoPor
          },
          editingPreviousEmail
        )
      : await registrarNuevoDocente({
          nombre_completo: nuevoNombre.trim(),
          rfc: nuevoRfc.trim().toUpperCase(),
          correo_institucional: cleanCorreo,
          academia: nuevaAcademia,
          rol: nuevoRol,
          nivel_acceso: nuevoNivelAcceso,
          clave_acceso: nuevaClave.trim().toUpperCase(),
          estatus_autorizacion: nuevoEstatus,
          registrado_por: 'Administrador DGETI'
        });
    setSavingAction(false);

    if (!result.success) {
      setDocenteFormError(result.error || 'Ocurrió un error al guardar el docente en Firebase.');
      return;
    }

    setDocenteSuccessNotice(
      editingDocenteId
        ? `¡Profesor ${result.docente?.nombre_completo} actualizado en Firebase (${result.docente?.correo_institucional})!`
        : `¡Profesor ${result.docente?.nombre_completo} guardado en Firebase como ${result.docente?.estatus_autorizacion}!`
    );
    setEditingDocenteId(null);
    setEditingPreviousEmail(undefined);
    setNuevoNombre('');
    setNuevoRfc('');
    setNuevoCorreo('');
    setNuevaClave('');
    setDocenteFormError(null);
    setMostrarModalAltaDocente(false);

    setTimeout(() => setDocenteSuccessNotice(null), 4000);
  };

  const handleCambiarEstatusDocenteClick = async (id: string, nuevoEst: 'AUTORIZADO' | 'PENDIENTE' | 'REVOCADO') => {
    setSavingAction(true);
    const res = await cambiarEstatusDocente(id, nuevoEst);
    setSavingAction(false);
    if (!res.success) {
      showError(res.error || 'No se pudo actualizar el estatus del docente en Firebase.');
    } else {
      showSaved(`Estatus actualizado a ${nuevoEst}.`);
    }
  };

  const handleCambiarNivelAccesoDocenteClick = async (id: string, nuevoNiv: 'editor' | 'lector') => {
    setSavingAction(true);
    const res = await cambiarNivelAccesoDocente(id, nuevoNiv);
    setSavingAction(false);
    if (!res.success) {
      showError(res.error || 'No se pudo actualizar el nivel de acceso del docente.');
    } else {
      showSaved(`Nivel de acceso actualizado a ${nuevoNiv === 'editor' ? 'Editor (Modifica)' : 'Lector (Solo Ver)'}.`);
    }
  };

  const handleEliminarDocenteConfirmado = async (id: string) => {
    setConfirmDeleteDocenteId(null);
    setSavingAction(true);
    const res = await eliminarDocente(id);
    setSavingAction(false);
    if (!res.success) {
      showError(res.error || 'No se pudo eliminar el docente de Firebase.');
    } else {
      showSaved('Docente eliminado de la base única de Firebase.');
    }
  };

  const handleGenerarClaveAleatoria = () => {
    const prefixes = ['PROFE', 'ACAD', 'CETIS', 'DOC'];
    const p = prefixes[Math.floor(Math.random() * prefixes.length)];
    const num = Math.floor(1000 + Math.random() * 9000);
    setNuevaClave(`${p}${num}`);
  };

  const handleCopiarClave = (clave: string) => {
    navigator.clipboard.writeText(clave);
    setCopyNotice('Clave copiada al portapapeles.');
    setTimeout(() => setCopyNotice(null), 2500);
  };

  const docentesFiltrados = docentes.filter(d => {
    const matchesSearch = d.nombre_completo.toLowerCase().includes(searchDocente.toLowerCase()) ||
                          d.rfc.toLowerCase().includes(searchDocente.toLowerCase()) ||
                          d.correo_institucional.toLowerCase().includes(searchDocente.toLowerCase());
    const matchesAcademia = filterDocenteAcademia === 'TODAS' || d.academia === filterDocenteAcademia;
    const matchesEstatus = filterDocenteEstatus === 'TODOS' || d.estatus_autorizacion === filterDocenteEstatus;
    return matchesSearch && matchesAcademia && matchesEstatus;
  });

  // Calculate statistics
  let tutoresVerificadosCount = 0;
  estudiantes.forEach(est => {
    if (est.tutor?.verificado) tutoresVerificadosCount++;
  });

  const handleSaveFicha = async () => {
    setSavingAction(true);
    const res = await saveFichaAcademia(currentFicha);
    setSavingAction(false);
    if (!res.success) {
      showError(res.error || 'No se pudo guardar la Ficha de Academia en Firebase.');
      return;
    }
    setFichasDrafts(prev => {
      const next = { ...prev };
      delete next[selectedAcademia];
      return next;
    });
    showSaved('Ficha de Academia guardada en la base única de Firebase.');
  };

  const handleSaveOficio = async () => {
    setSavingAction(true);
    const res = await saveOficioCircular(oficio);
    setSavingAction(false);
    if (!res.success) {
      showError(res.error || 'No se pudo guardar el Oficio Circular en Firebase.');
      return;
    }
    setOficioDraft(null);
    showSaved('Oficio Circular actualizado en Firebase.');
  };

  const handleExportCSV = () => {
    const headers = [
      'Numero_Control', 
      'Nombre_Completo', 
      'Grupo', 
      'Turno', 
      'Tutor_Nombre', 
      'Tutor_Correo', 
      'Tutor_Verificado', 
      'Avance_Orientacion_Pct', 
      'Promedio_Quiz', 
      'Token', 
      'Carrera_Sugerida',
      'Pts_Programacion_40',
      'Pts_RRHH_40',
      'Pts_Comercio_40',
      'Pts_Cosmetologia_40',
      'Empate_Detectado'
    ];
    const rows = estudiantes.map(e => {
      const prog = dbSnapshot.progresos[e.num_control] || getProgresoVirtual(e.num_control);
      const evalVoc = dbSnapshot.evaluaciones[e.num_control] || null;
      const pts = evalVoc ? deriveVocationalMetrics(evalVoc).puntajes : null;
      return [
        `"${e.num_control}"`,
        `"${e.nombre_completo}"`,
        `"${e.grupo}"`,
        `"MATUTINO"`,
        `"${e.tutor?.nombre_tutor || 'No asignado'}"`,
        `"${e.tutor?.correo_tutor || (isPasswordReadOnlySession ? 'Dato confidencial' : 'No asignado')}"`,
        `"${e.tutor?.verificado ? 'SI (FIRMADO)' : 'NO (PENDIENTE)'}"`,
        `"${prog.porcentaje_virtual}%"`,
        `"${prog.promedio_cuestionarios}"`,
        `"${prog.clave_unica_token || 'N/A'}"`,
        `"${evalVoc?.carrera_sugerida || 'N/A'}"`,
        `"${pts?.programacion ?? 'N/A'}"`,
        `"${pts?.rrhh ?? 'N/A'}"`,
        `"${pts?.comercio ?? 'N/A'}"`,
        `"${pts?.cosmetologia ?? 'N/A'}"`,
        `"${(evalVoc?.especialidades_empatadas?.length ?? 0) > 1 ? 'SI' : 'NO'}"`
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `CETis7_Feria2026_Reporte_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportCSVAccesosGoogle = () => {
    const headers = [
      'UID',
      'Correo_Google',
      'Nombre_Google',
      'Rol_Plataforma',
      'Total_Accesos',
      'Primer_Acceso_ISO',
      'Ultimo_Acceso_ISO',
      'Ultimo_Origen'
    ];
    const rows = dbSnapshot.accesosGoogle.map(acc => [
      `"${acc.uid}"`,
      `"${acc.email}"`,
      `"${(acc.nombre_google || '').replace(/"/g, '""')}"`,
      `"${acc.es_admin ? `ADMIN UNICO (${BOOTSTRAPPED_ADMIN_EMAIL})` : 'Usuario Google'}"`,
      `"${acc.total_accesos}"`,
      `"${acc.primer_acceso}"`,
      `"${acc.ultimo_acceso}"`,
      `"${acc.ultimo_origen}"`
    ].join(','));

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `CETis7_Accesos_Google_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleOpenModalReinicio = () => {
    setModoInicialRespaldo('reiniciar');
    setMostrarModalRespaldo(true);
  };

  const handleOpenModalRespaldo = () => {
    setModoInicialRespaldo('respaldar');
    setMostrarModalRespaldo(true);
  };

  // Filter students for padrón (Turno Único Matutino)
  const filteredEstudiantes = estudiantes.filter(e => {
    const matchesSearch = e.nombre_completo.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          e.num_control.includes(searchQuery);
    const matchesGrupo = filterGrupo === 'TODOS' || e.grupo === filterGrupo;
    const matchesTutor = filterTutor === 'TODOS' || 
                         (filterTutor === 'VERIFICADOS' && e.tutor?.verificado) ||
                         (filterTutor === 'PENDIENTES' && !e.tutor?.verificado);
    return matchesSearch && matchesGrupo && matchesTutor;
  });

  const filteredAccesosGoogle = dbSnapshot.accesosGoogle.filter(acc => {
    const q = searchAccesos.trim().toLowerCase();
    const matchesSearch =
      !q ||
      acc.email.toLowerCase().includes(q) ||
      (acc.nombre_google || '').toLowerCase().includes(q) ||
      acc.uid.toLowerCase().includes(q) ||
      (acc.ultimo_origen || '').toLowerCase().includes(q);
    const origen = (acc.ultimo_origen || '').toLowerCase();
    const matchesOrigen =
      filterAccesosOrigen === 'TODOS' ||
      (filterAccesosOrigen === 'VERCEL' && origen.includes('vercel.app')) ||
      (filterAccesosOrigen === 'AISTUDIO' && !origen.includes('vercel.app')) ||
      (filterAccesosOrigen === 'ADMIN' && acc.es_admin);
    return matchesSearch && matchesOrigen;
  });

  return (
    <div className="space-y-6">
      {/* Top Navigation for Academic Subdirection */}
      <div className="no-print bg-white rounded-xl border border-stone-200 p-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-3 mb-3">
          <div>
            <span className="text-xs uppercase tracking-wider text-stone-500 font-semibold">Dirección & Subdirección Académica</span>
            <h3 className="text-lg font-bold text-stone-900">Coordinación Técnico-Pedagógica DGETI · Ciclo 2026</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {effectiveIsAdmin && (
              <>
                {/* Botón para Respaldar Alumnos y Docentes */}
                <button
                  onClick={handleOpenModalRespaldo}
                  title="Descargar copia de seguridad en JSON de alumnos y profesores"
                  className="px-3 py-1.5 text-xs font-bold text-[#721B32] bg-[#721B32]/10 hover:bg-[#721B32]/20 border border-[#721B32]/30 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <Download className="w-3.5 h-3.5 text-[#721B32]" />
                  <span>Respaldar Datos (.JSON)</span>
                </button>

                {/* Botón para Reiniciar Alumnos y Docentes */}
                <button
                  onClick={handleOpenModalReinicio}
                  title="Reiniciar alumnos y/o docentes a valores oficiales o en blanco"
                  className="px-3 py-1.5 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-300 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-red-600" />
                  <span>Reiniciar Alumnos y Docentes</span>
                </button>
              </>
            )}

            <button
              onClick={handleExportCSV}
              className="px-2.5 py-1.5 text-xs font-semibold text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-stone-600" />
              <span>Reporte CSV</span>
            </button>
          </div>
        </div>

        {/* Subtabs */}
        <div className="flex items-center gap-2 overflow-x-auto text-xs font-medium">
          <button
            onClick={() => setSubTab('tablero')}
            className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              subTab === 'tablero' ? 'bg-[#721B32] text-white font-semibold' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            1. Tablero de Matrícula (Gráficos)
          </button>
          <button
            onClick={() => setSubTab('ficha')}
            className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              subTab === 'ficha' ? 'bg-[#721B32] text-white font-semibold' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            2. Ficha Estandarizada de Academia
          </button>
          <button
            onClick={() => setSubTab('circular')}
            className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              subTab === 'circular' ? 'bg-[#721B32] text-white font-semibold' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            3. Circular Oficial DGETI
          </button>
          <button
            onClick={() => setSubTab('padron')}
            className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              subTab === 'padron' ? 'bg-[#721B32] text-white font-semibold' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            4. Padrón Estudiantil & Validaciones
          </button>
          {effectiveIsAdmin && (
            <>
              <button
                onClick={() => setSubTab('docentes')}
                className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  subTab === 'docentes' ? 'bg-[#721B32] text-white font-semibold' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                5. Padrón Docentes Autorizados ({docentes.filter(d => d.estatus_autorizacion === 'AUTORIZADO').length})
              </button>
              <button
                onClick={() => setSubTab('accesos')}
                className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  subTab === 'accesos' ? 'bg-[#721B32] text-white font-semibold' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                6. Accesos Google ({dbSnapshot.accesosGoogle.length})
              </button>
            </>
          )}
        </div>
      </div>

      {/* Role Banner: Full Admin vs. Docente Read-Only Consultation */}
      {effectiveIsAdmin ? (
        <div className="no-print bg-gradient-to-r from-amber-50 to-stone-50 border-2 border-amber-300 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-200 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-200 text-amber-950 flex items-center justify-center font-bold shrink-0 border border-amber-400 shadow-2xs">
                <Sparkles className="w-5 h-5 text-amber-900" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-[10px] uppercase font-bold text-amber-800 tracking-wider">
                  <span>Administrador Único Activo ({BOOTSTRAPPED_ADMIN_EMAIL})</span>
                  <span>•</span>
                  <span>Centro de Configuración y Edición</span>
                </div>
                <h3 className="text-sm sm:text-base font-bold text-amber-950">
                  ¿Dónde y cómo modificar Cuestionarios, Test, Videos, Docentes y Circulares?
                </h3>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
            <button
              onClick={() => setSubTab('circular')}
              className="p-3 bg-white rounded-xl border border-amber-200 hover:border-[#721B32] hover:shadow-xs transition-all text-left space-y-1 cursor-pointer group"
            >
              <div className="font-bold text-[#721B32] flex items-center justify-between">
                <span>1. Circular Oficial</span>
                <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded font-mono-code">DGETI</span>
              </div>
              <p className="text-[11px] text-stone-600 leading-tight">
                Edita e imprime el oficio circular oficial dirigido a presidentes de academia y tutores.
              </p>
            </button>

            <button
              onClick={() => {
                setSubTab('ficha');
              }}
              className="p-3 bg-white rounded-xl border border-amber-200 hover:border-[#721B32] hover:shadow-xs transition-all text-left space-y-1 cursor-pointer group"
            >
              <div className="font-bold text-[#721B32] flex items-center justify-between">
                <span>2. Cuestionarios Examen</span>
                <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded font-mono-code">CRUD</span>
              </div>
              <p className="text-[11px] text-stone-600 leading-tight">
                Añade o edita preguntas, opciones de respuesta y explicaciones de las 4 especialidades.
              </p>
            </button>

            <button
              onClick={() => {
                setSubTab('docentes');
              }}
              className="p-3 bg-white rounded-xl border border-amber-200 hover:border-[#721B32] hover:shadow-xs transition-all text-left space-y-1 cursor-pointer group"
            >
              <div className="font-bold text-[#721B32] flex items-center justify-between">
                <span>3. Padrón Docentes</span>
                <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded font-mono-code">Acceso</span>
              </div>
              <p className="text-[11px] text-stone-600 leading-tight">
                Registra o edita el correo Google de tus docentes para habilitar su entrada en Dirección.
              </p>
            </button>

            <button
              onClick={() => {
                setSubTab('ficha');
              }}
              className="p-3 bg-white rounded-xl border border-amber-200 hover:border-[#721B32] hover:shadow-xs transition-all text-left space-y-1 cursor-pointer group"
            >
              <div className="font-bold text-[#721B32] flex items-center justify-between">
                <span>4. Videos & Galería</span>
                <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded font-mono-code">YouTube/Drive</span>
              </div>
              <p className="text-[11px] text-stone-600 leading-tight">
                Inserta URLs de videos de YouTube, enlaces de Google Drive y fotos de trabajos estudiantiles.
              </p>
            </button>
          </div>
        </div>
      ) : effectiveIsEditor ? (
        <div className="no-print bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <Edit3 className="w-5 h-5 text-white" />
            </div>
            <div className="text-xs text-emerald-950 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[10px] uppercase font-bold text-emerald-800 tracking-wider">
                <span>Acceso Docente Autorizado · Perfil Editor</span>
                <span>•</span>
                <span>{effectiveDocenteAcceso?.rol || 'Personal Académico'}</span>
                {effectiveDocenteAcceso?.academia && (
                  <>
                    <span>•</span>
                    <span className="capitalize">
                      Academia: {effectiveDocenteAcceso.academia === 'rrhh' ? 'Recursos Humanos' : effectiveDocenteAcceso.academia}
                    </span>
                  </>
                )}
              </div>
              <h3 className="text-sm sm:text-base font-bold text-emerald-950">
                Modo Editor Docente — {effectiveDocenteAcceso?.nombre_completo || sesionActiva?.nombre || 'Docente CETis No. 7'}
              </h3>
              <p className="text-xs text-emerald-900 leading-relaxed">
                Tienes permisos de edición habilitados por la Dirección General para modificar fichas técnicas, proyectos destacados, videos demostrativos, galería de fotos/videos y el banco de reactivos.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="no-print bg-blue-50 border-2 border-blue-200 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-900 flex items-center justify-center shrink-0 border border-blue-300">
              <Eye className="w-5 h-5 text-blue-800" />
            </div>
            <div className="text-xs text-blue-950 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[10px] uppercase font-bold text-blue-800 tracking-wider">
                <span>
                  {isPasswordReadOnlySession
                    ? 'Acceso vía Dirección (Nombre y Contraseña) · Solo Consulta'
                    : 'Acceso Docente Autorizado · Perfil Lector'}
                </span>
                <span>•</span>
                <span>{effectiveDocenteAcceso?.rol || 'Personal Académico'}</span>
                {effectiveDocenteAcceso?.academia && (
                  <>
                    <span>•</span>
                    <span className="capitalize">
                      Academia: {effectiveDocenteAcceso.academia === 'rrhh' ? 'Recursos Humanos' : effectiveDocenteAcceso.academia}
                    </span>
                  </>
                )}
              </div>
              <h3 className="text-sm sm:text-base font-bold text-blue-950">
                Modo Consulta / Lector — {effectiveDocenteAcceso?.nombre_completo || sesionActiva?.nombre || 'Docente CETis No. 7'}
              </h3>
              <p className="text-xs text-blue-900 leading-relaxed">
                Tienes acceso completo de lectura para consultar el tablero de matrícula, estadísticas del Test Vocacional (40 reactivos) y Cuestionarios de las 4 especialidades, fichas de academia, circular DGETI, padrón estudiantil y reportes CSV. <strong>No está permitido modificar ni eliminar información.</strong> Para solicitar edición administrativa, contacta a Dirección (<strong className="font-mono-code">{BOOTSTRAPPED_ADMIN_EMAIL}</strong>).
              </p>
            </div>
          </div>
        </div>
      )}

      {savedNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {actionErrorNotice && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{actionErrorNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionErrorNotice(null)}
            className="text-red-700 hover:text-red-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Subtab 1: Tablero de Matrícula y Gráficos de Barras */}
      {subTab === 'tablero' && (
        <MatriculaDashboard />
      )}

      {/* Subtab 2: Ficha Estandarizada de Requerimiento de Material a Academias */}
      {subTab === 'ficha' && (
        <div className="space-y-6">
          {/* Academy Picker Bar */}
          <div className="no-print bg-white p-4 rounded-xl border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-stone-600">Seleccionar Academia:</span>
              <div className="flex items-center gap-1">
                {(['programacion', 'comercio', 'rrhh', 'cosmetologia'] as SpecialtyId[]).map(id => (
                  <button
                    key={id}
                    onClick={() => setSelectedAcademia(id)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold capitalize transition-all ${
                      selectedAcademia === id
                        ? 'bg-[#721B32] text-white shadow-xs'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    {id === 'rrhh' ? 'Recursos Humanos' : id}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {effectiveIsEditor && (
                <button
                  onClick={handleSaveFicha}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  Guardar Ficha
                </button>
              )}
              <button
                onClick={() => window.print()}
                className="px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 transition-colors flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir Formato Oficial
              </button>
            </div>
          </div>

          {/* Standardized Form Preview / Editor */}
          <div className="bg-white rounded-2xl border-2 border-stone-300 p-4 sm:p-8 max-w-4xl mx-auto shadow-sm print-shadow-none print-border print-break-inside-avoid">
            {/* Form Header */}
            <div className="border-b-2 border-stone-800 pb-3 text-center space-y-1 font-mono-code">
              <div className="text-[11px] text-stone-600 font-bold uppercase">
                CETis No. 7 "MIGUEL LERDO DE TEJADA" | FERIA DE ESPECIALIDADES 2026
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-stone-900 tracking-wide uppercase">
                FICHA DE REGISTRO DE CONTENIDOS Y ACTIVIDADES DE ACADEMIA
              </h2>
            </div>

            {/* Datos de la Academia */}
            <div className="py-4 border-b border-stone-300 space-y-3 text-xs">
              <div className="font-bold text-stone-900 uppercase font-mono-code text-[11px]">
                DATOS DE LA ACADEMIA
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-stone-700 block mb-0.5">Nombre de la Especialidad:</label>
                  <input
                    type="text"
                    readOnly={!effectiveIsEditor}
                    value={currentFicha.nombre_especialidad}
                    onChange={e => {
                      const updated = { ...currentFicha, nombre_especialidad: e.target.value };
                      setFichas(prev => ({ ...prev, [selectedAcademia]: updated }));
                    }}
                    className="w-full p-2.5 sm:p-2 text-base sm:text-xs border border-stone-300 rounded bg-stone-50 font-medium"
                  />
                </div>
                <div>
                  <label className="font-semibold text-stone-700 block mb-0.5">Presidente de Academia:</label>
                  <input
                    type="text"
                    readOnly={!effectiveIsEditor}
                    value={currentFicha.presidente_academia}
                    onChange={e => {
                      const updated = { ...currentFicha, presidente_academia: e.target.value };
                      setFichas(prev => ({ ...prev, [selectedAcademia]: updated }));
                    }}
                    className="w-full p-2.5 sm:p-2 text-base sm:text-xs border border-stone-300 rounded bg-stone-50 font-medium"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-stone-700 block mb-0.5">Integrantes de la Academia:</label>
                <input
                  type="text"
                  readOnly={!effectiveIsEditor}
                  value={currentFicha.integrantes_academia.join(', ')}
                  onChange={e => {
                    const updated = { ...currentFicha, integrantes_academia: e.target.value.split(',').map(s => s.trim()) };
                    setFichas(prev => ({ ...prev, [selectedAcademia]: updated }));
                  }}
                  className="w-full p-2.5 sm:p-2 text-base sm:text-xs border border-stone-300 rounded bg-stone-50"
                />
              </div>
            </div>

            {/* Contenido Académico en Plataforma */}
            <div className="py-4 border-b border-stone-300 space-y-4 text-xs">
              <div className="font-bold text-[#721B32] uppercase font-mono-code text-[11px]">
                CONTENIDO DE ACADEMIA EN PLATAFORMA (100% Digital - Cuestionarios, Video y Galería)
              </div>

              <div>
                <label className="font-semibold text-stone-800 block mb-1">
                  1. RESUMEN EJECUTIVO DE LA CARRERA (Máx. 150 palabras)
                </label>
                <textarea
                  rows={3}
                  readOnly={!effectiveIsEditor}
                  value={currentFicha.resumen_ejecutivo}
                  onChange={e => {
                    const updated = { ...currentFicha, resumen_ejecutivo: e.target.value };
                    setFichas(prev => ({ ...prev, [selectedAcademia]: updated }));
                  }}
                  className="w-full p-2.5 sm:p-2 text-base sm:text-xs border border-stone-300 rounded bg-stone-50"
                />
              </div>

              <div>
                <label className="font-semibold text-stone-800 block mb-2 text-sm flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-bold">
                    <Video className="w-4 h-4 text-[#721B32]" />
                    2. RECURSOS MULTIMEDIA Y GALERÍA AUDIOVISUAL DE LA ACADEMIA
                  </span>
                  <span className="text-xs text-stone-500 font-normal">Soporte YouTube y Google Drive</span>
                </label>

                <div className="space-y-4 bg-stone-50 p-4 rounded-xl border border-stone-300">
                  {/* SECCIÓN A: Video de la Academia realizado por los profesores */}
                  <div className="bg-white p-4 rounded-lg border border-stone-200 space-y-3">
                    <div className="flex items-center justify-between border-b border-stone-200 pb-2">
                      <span className="font-bold text-stone-900 text-xs flex items-center gap-1.5">
                        <Video className="w-4 h-4 text-[#721B32]" />
                        a) Video Oficial de la Academia (Realizado por Profesores)
                      </span>
                      {(() => {
                        const url = currentFicha.recursos_multimedia.video_academia?.url_video || '';
                        const parsed = parseEmbedMediaUrl(url);
                        return (
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            parsed.type === 'youtube' ? 'bg-red-100 text-red-800 border border-red-200' :
                            parsed.type === 'drive' ? 'bg-blue-100 text-blue-800 border border-blue-200' :
                            'bg-stone-100 text-stone-700'
                          }`}>
                            {parsed.providerLabel}
                          </span>
                        );
                      })()}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="md:col-span-2">
                        <label className="font-semibold text-stone-700 block mb-0.5">
                          Enlace de Video (YouTube o Google Drive):
                        </label>
                        <input
                          type="text"
                          readOnly={!effectiveIsEditor}
                          placeholder="Ej: https://www.youtube.com/watch?v=... o https://drive.google.com/file/d/.../view"
                          value={currentFicha.recursos_multimedia.video_academia?.url_video || ''}
                          onChange={e => {
                            const currentVal = currentFicha.recursos_multimedia.video_academia || {
                              titulo: `Video Oficial de la Academia de ${currentFicha.nombre_especialidad}`,
                              duracion: '3:30 min',
                              presentador: currentFicha.presidente_academia,
                              descripcion: currentFicha.resumen_ejecutivo,
                              url_video: ''
                            };
                            const updatedVid = { ...currentVal, url_video: e.target.value };
                            const updatedFicha = {
                              ...currentFicha,
                              recursos_multimedia: {
                                ...currentFicha.recursos_multimedia,
                                video_academia: updatedVid
                              }
                            };
                            setFichas(prev => ({ ...prev, [selectedAcademia]: updatedFicha }));
                          }}
                          className="w-full p-2 text-xs border border-stone-300 rounded bg-stone-50 font-mono-code focus:ring-1 focus:ring-[#721B32]"
                        />
                      </div>

                      <div>
                        <label className="font-semibold text-stone-700 block mb-0.5">Título del Video Oficial:</label>
                        <input
                          type="text"
                          readOnly={!effectiveIsEditor}
                          value={currentFicha.recursos_multimedia.video_academia?.titulo || `Video Oficial de ${currentFicha.nombre_especialidad}`}
                          onChange={e => {
                            const currentVal = currentFicha.recursos_multimedia.video_academia || {
                              titulo: '',
                              duracion: '3:30 min',
                              presentador: currentFicha.presidente_academia,
                              descripcion: currentFicha.resumen_ejecutivo,
                              url_video: ''
                            };
                            const updatedVid = { ...currentVal, titulo: e.target.value };
                            const updatedFicha = {
                              ...currentFicha,
                              recursos_multimedia: {
                                ...currentFicha.recursos_multimedia,
                                video_academia: updatedVid
                              }
                            };
                            setFichas(prev => ({ ...prev, [selectedAcademia]: updatedFicha }));
                          }}
                          className="w-full p-2 text-xs border border-stone-300 rounded bg-stone-50"
                        />
                      </div>

                      <div>
                        <label className="font-semibold text-stone-700 block mb-0.5">Docente / Presentador:</label>
                        <input
                          type="text"
                          readOnly={!effectiveIsEditor}
                          value={currentFicha.recursos_multimedia.video_academia?.presentador || currentFicha.presidente_academia}
                          onChange={e => {
                            const currentVal = currentFicha.recursos_multimedia.video_academia || {
                              titulo: `Video Oficial de ${currentFicha.nombre_especialidad}`,
                              duracion: '3:30 min',
                              presentador: '',
                              descripcion: currentFicha.resumen_ejecutivo,
                              url_video: ''
                            };
                            const updatedVid = { ...currentVal, presentador: e.target.value };
                            const updatedFicha = {
                              ...currentFicha,
                              recursos_multimedia: {
                                ...currentFicha.recursos_multimedia,
                                video_academia: updatedVid
                              }
                            };
                            setFichas(prev => ({ ...prev, [selectedAcademia]: updatedFicha }));
                          }}
                          className="w-full p-2 text-xs border border-stone-300 rounded bg-stone-50"
                        />
                      </div>

                      <div>
                        <label className="font-semibold text-stone-700 block mb-0.5">Duración (ej: 4:15 min):</label>
                        <input
                          type="text"
                          readOnly={!effectiveIsEditor}
                          value={currentFicha.recursos_multimedia.video_academia?.duracion || '3:30 min'}
                          onChange={e => {
                            const currentVal = currentFicha.recursos_multimedia.video_academia || {
                              titulo: `Video Oficial de ${currentFicha.nombre_especialidad}`,
                              duracion: '3:30 min',
                              presentador: currentFicha.presidente_academia,
                              descripcion: currentFicha.resumen_ejecutivo,
                              url_video: ''
                            };
                            const updatedVid = { ...currentVal, duracion: e.target.value };
                            const updatedFicha = {
                              ...currentFicha,
                              recursos_multimedia: {
                                ...currentFicha.recursos_multimedia,
                                video_academia: updatedVid
                              }
                            };
                            setFichas(prev => ({ ...prev, [selectedAcademia]: updatedFicha }));
                          }}
                          className="w-full p-2 text-xs border border-stone-300 rounded bg-stone-50 font-mono-code"
                        />
                      </div>

                      <div>
                        <label className="font-semibold text-stone-700 block mb-0.5">Sinopsis / Descripción Pedagógica:</label>
                        <input
                          type="text"
                          readOnly={!effectiveIsEditor}
                          value={currentFicha.recursos_multimedia.video_academia?.descripcion || ''}
                          onChange={e => {
                            const currentVal = currentFicha.recursos_multimedia.video_academia || {
                              titulo: `Video Oficial de ${currentFicha.nombre_especialidad}`,
                              duracion: '3:30 min',
                              presentador: currentFicha.presidente_academia,
                              descripcion: '',
                              url_video: ''
                            };
                            const updatedVid = { ...currentVal, descripcion: e.target.value };
                            const updatedFicha = {
                              ...currentFicha,
                              recursos_multimedia: {
                                ...currentFicha.recursos_multimedia,
                                video_academia: updatedVid
                              }
                            };
                            setFichas(prev => ({ ...prev, [selectedAcademia]: updatedFicha }));
                          }}
                          className="w-full p-2 text-xs border border-stone-300 rounded bg-stone-50"
                        />
                      </div>
                    </div>
                  </div>

                  {/* SECCIÓN B: Galería con videos o fotos de los trabajos realizados por los alumnos */}
                  <div className="bg-white p-4 rounded-lg border border-stone-200 space-y-3">
                    <div className="flex items-center justify-between border-b border-stone-200 pb-2">
                      <span className="font-bold text-stone-900 text-xs flex items-center gap-1.5">
                        <Film className="w-4 h-4 text-[#721B32]" />
                        b) Galería con videos o fotos de los trabajos realizados por los alumnos
                      </span>
                      {effectiveIsEditor && (
                        <button
                          type="button"
                          onClick={() => {
                            const currentGal = currentFicha.recursos_multimedia.galeria_alumnos || [];
                            const nuevoItem: ItemGaleriaAlumno = {
                              id: `gal-${Date.now()}`,
                              titulo: 'Nuevo Proyecto de Alumnos',
                              alumnos: 'Equipo de Estudiantes',
                              semestre: '5° Semestre',
                              tipo: 'video',
                              url_media: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                              descripcion: 'Descripción del trabajo desarrollado en laboratorio.'
                            };
                            const updatedFicha = {
                              ...currentFicha,
                              recursos_multimedia: {
                                ...currentFicha.recursos_multimedia,
                                galeria_alumnos: [...currentGal, nuevoItem]
                              }
                            };
                            setFichas(prev => ({ ...prev, [selectedAcademia]: updatedFicha }));
                          }}
                          className="px-2.5 py-1 bg-[#721B32] text-white rounded text-[11px] font-bold flex items-center gap-1 hover:bg-[#5c1628] transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Agregar Trabajo de Alumno
                        </button>
                      )}
                    </div>

                    <div className="space-y-3">
                      {((currentFicha.recursos_multimedia.galeria_alumnos && currentFicha.recursos_multimedia.galeria_alumnos.length > 0)
                        ? currentFicha.recursos_multimedia.galeria_alumnos
                        : []
                      ).map((item, idx) => {
                        const parsed = parseEmbedMediaUrl(item.url_media, item.tipo);

                        return (
                          <div key={item.id || idx} className="p-3 bg-stone-50 border border-stone-200 rounded-lg space-y-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-stone-900 flex items-center gap-1.5">
                                #{idx + 1}
                                <span className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-mono-code ${
                                  item.tipo === 'video' ? 'bg-red-100 text-red-800' : 'bg-blue-100 text-blue-800'
                                }`}>
                                  {item.tipo}
                                </span>
                                {item.titulo}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-stone-500 font-mono-code">{parsed.providerLabel}</span>
                                {effectiveIsEditor && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const currentGal = currentFicha.recursos_multimedia.galeria_alumnos || [];
                                      const updatedGal = currentGal.filter(g => g.id !== item.id);
                                      const updatedFicha = {
                                        ...currentFicha,
                                        recursos_multimedia: {
                                          ...currentFicha.recursos_multimedia,
                                          galeria_alumnos: updatedGal
                                        }
                                      };
                                      setFichas(prev => ({ ...prev, [selectedAcademia]: updatedFicha }));
                                    }}
                                    className="text-red-600 hover:text-red-800 p-1 cursor-pointer"
                                    title="Eliminar este trabajo"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                              <div>
                                <label className="font-semibold text-stone-700 text-[10px] block">Título:</label>
                                <input
                                  type="text"
                                  readOnly={!effectiveIsEditor}
                                  value={item.titulo}
                                  onChange={e => {
                                    const currentGal = currentFicha.recursos_multimedia.galeria_alumnos || [];
                                    const updatedGal = currentGal.map(g => g.id === item.id ? { ...g, titulo: e.target.value } : g);
                                    setFichas(prev => ({
                                      ...prev,
                                      [selectedAcademia]: {
                                        ...currentFicha,
                                        recursos_multimedia: { ...currentFicha.recursos_multimedia, galeria_alumnos: updatedGal }
                                      }
                                    }));
                                  }}
                                  className="w-full p-1.5 text-xs border border-stone-300 rounded bg-white"
                                />
                              </div>

                              <div>
                                <label className="font-semibold text-stone-700 text-[10px] block">Alumnos Autores:</label>
                                <input
                                  type="text"
                                  readOnly={!effectiveIsEditor}
                                  value={item.alumnos}
                                  onChange={e => {
                                    const currentGal = currentFicha.recursos_multimedia.galeria_alumnos || [];
                                    const updatedGal = currentGal.map(g => g.id === item.id ? { ...g, alumnos: e.target.value } : g);
                                    setFichas(prev => ({
                                      ...prev,
                                      [selectedAcademia]: {
                                        ...currentFicha,
                                        recursos_multimedia: { ...currentFicha.recursos_multimedia, galeria_alumnos: updatedGal }
                                      }
                                    }));
                                  }}
                                  className="w-full p-1.5 text-xs border border-stone-300 rounded bg-white"
                                />
                              </div>

                              <div>
                                <label className="font-semibold text-stone-700 text-[10px] block">Semestre:</label>
                                <input
                                  type="text"
                                  readOnly={!effectiveIsEditor}
                                  value={item.semestre}
                                  onChange={e => {
                                    const currentGal = currentFicha.recursos_multimedia.galeria_alumnos || [];
                                    const updatedGal = currentGal.map(g => g.id === item.id ? { ...g, semestre: e.target.value } : g);
                                    setFichas(prev => ({
                                      ...prev,
                                      [selectedAcademia]: {
                                        ...currentFicha,
                                        recursos_multimedia: { ...currentFicha.recursos_multimedia, galeria_alumnos: updatedGal }
                                      }
                                    }));
                                  }}
                                  className="w-full p-1.5 text-xs border border-stone-300 rounded bg-white"
                                />
                              </div>

                              <div>
                                <label className="font-semibold text-stone-700 text-[10px] block">Tipo de Medio:</label>
                                <select
                                  disabled={!effectiveIsEditor}
                                  value={item.tipo}
                                  onChange={e => {
                                    const currentGal = currentFicha.recursos_multimedia.galeria_alumnos || [];
                                    const updatedGal = currentGal.map(g => g.id === item.id ? { ...g, tipo: e.target.value as 'video' | 'foto' } : g);
                                    setFichas(prev => ({
                                      ...prev,
                                      [selectedAcademia]: {
                                        ...currentFicha,
                                        recursos_multimedia: { ...currentFicha.recursos_multimedia, galeria_alumnos: updatedGal }
                                      }
                                    }));
                                  }}
                                  className="w-full p-1.5 text-xs border border-stone-300 rounded bg-white font-medium"
                                >
                                  <option value="video">Video (YouTube / Drive)</option>
                                  <option value="foto">Fotografía / Imagen</option>
                                </select>
                              </div>

                              <div className="sm:col-span-2 lg:col-span-4">
                                <label className="font-semibold text-stone-700 text-[10px] block">URL de Media (YouTube / Google Drive / Foto):</label>
                                <input
                                  type="text"
                                  readOnly={!effectiveIsEditor}
                                  value={item.url_media}
                                  onChange={e => {
                                    const currentGal = currentFicha.recursos_multimedia.galeria_alumnos || [];
                                    const updatedGal = currentGal.map(g => g.id === item.id ? { ...g, url_media: e.target.value } : g);
                                    setFichas(prev => ({
                                      ...prev,
                                      [selectedAcademia]: {
                                        ...currentFicha,
                                        recursos_multimedia: { ...currentFicha.recursos_multimedia, galeria_alumnos: updatedGal }
                                      }
                                    }));
                                  }}
                                  className="w-full p-1.5 text-xs border border-stone-300 rounded bg-white font-mono-code"
                                />
                              </div>

                              <div className="sm:col-span-2 lg:col-span-4">
                                <label className="font-semibold text-stone-700 text-[10px] block">Descripción corta del proyecto:</label>
                                <input
                                  type="text"
                                  readOnly={!effectiveIsEditor}
                                  value={item.descripcion}
                                  onChange={e => {
                                    const currentGal = currentFicha.recursos_multimedia.galeria_alumnos || [];
                                    const updatedGal = currentGal.map(g => g.id === item.id ? { ...g, descripcion: e.target.value } : g);
                                    setFichas(prev => ({
                                      ...prev,
                                      [selectedAcademia]: {
                                        ...currentFicha,
                                        recursos_multimedia: { ...currentFicha.recursos_multimedia, galeria_alumnos: updatedGal }
                                      }
                                    }));
                                  }}
                                  className="w-full p-1.5 text-xs border border-stone-300 rounded bg-white"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* SECCIÓN 3: BANCO DE REACTIVOS CRUD */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-200 pb-2">
                  <div>
                    <label className="font-bold text-stone-900 block text-xs flex items-center gap-2">
                      <span>3. BANCO DE REACTIVOS DE COMPROBACIÓN DE LECTURA</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-code font-bold bg-[#721B32]/10 text-[#721B32]">
                        {currentFicha.banco_reactivos.length} {currentFicha.banco_reactivos.length === 1 ? 'reactivo' : 'reactivos'}
                      </span>
                    </label>
                    <span className="text-[11px] text-stone-500">
                      Gestiona los reactivos diagnósticos para medir el indicador de comprensión (Mucho, Regular, Poco o Nada) en los alumnos.
                    </span>
                  </div>

                  {effectiveIsEditor && (
                    <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-center">
                      {confirmResetReactivos ? (
                        <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-300 px-2 py-1 rounded-lg text-[11px]">
                          <span className="font-semibold text-amber-950">¿Restablecer oficiales?</span>
                          <button
                            type="button"
                            disabled={savingAction}
                            onClick={() => void handleRestablecerReactivosConfirmado()}
                            className="px-2 py-0.5 bg-amber-700 text-white rounded font-bold cursor-pointer"
                          >
                            Sí
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmResetReactivos(false)}
                            className="px-2 py-0.5 bg-white border border-stone-300 text-stone-700 rounded cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmResetReactivos(true)}
                          title="Restablecer los reactivos originales sugeridos para esta academia"
                          className="px-2.5 py-1 text-[11px] font-semibold text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3 text-stone-500" />
                          <span>Restablecer</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleAbrirNuevoReactivo}
                        className="px-3 py-1 bg-[#721B32] hover:bg-[#5b1528] text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ Nuevo Reactivo</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Reactivos List */}
                <div className="space-y-3">
                  {currentFicha.banco_reactivos.map((r, rIdx) => {
                    const letraIdxMap: Record<string, number> = { a: 0, b: 1, c: 2, d: 3 };
                    const isInfo = Boolean(r.es_informativa || r.correcta.toLowerCase() === 'na');
                    const correctIdx = isInfo ? -1 : (letraIdxMap[r.correcta.toLowerCase()] ?? 0);

                    return (
                      <div
                        key={rIdx}
                        className="p-3.5 bg-stone-50/80 rounded-xl border border-stone-200 hover:border-stone-300 transition-all space-y-2.5 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-stone-200/80 text-stone-800 text-[10px] font-mono-code font-bold">
                              Pregunta #{rIdx + 1}
                            </span>
                            {r.bloque && (
                              <span className="px-2 py-0.5 rounded bg-[#721B32]/10 text-[#721B32] text-[10px] font-bold">
                                {r.bloque}
                              </span>
                            )}
                            {isInfo ? (
                              <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                                Informativa (0 pts · Contexto Logístico)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold flex items-center gap-1">
                                <Check className="w-3 h-3 text-emerald-600" />
                                Correcta: ({r.correcta.toUpperCase()})
                              </span>
                            )}
                          </div>

                          {effectiveIsEditor && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleAbrirEditarReactivo(rIdx)}
                                className="px-2 py-1 bg-white hover:bg-stone-100 text-stone-700 border border-stone-300 rounded text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                                title="Editar este reactivo"
                              >
                                <Edit3 className="w-3 h-3 text-stone-600" />
                                <span>Editar</span>
                              </button>
                              {confirmDeleteReactivoIdx === rIdx ? (
                                <div className="flex items-center gap-1 bg-red-50 border border-red-300 px-1.5 py-0.5 rounded text-[10px]">
                                  <button
                                    type="button"
                                    disabled={savingAction}
                                    onClick={() => void handleEliminarReactivoConfirmado(rIdx)}
                                    className="px-1.5 py-0.5 bg-red-700 text-white rounded font-bold cursor-pointer"
                                  >
                                    Eliminar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteReactivoIdx(null)}
                                    className="px-1.5 py-0.5 bg-white border border-stone-300 text-stone-700 rounded cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteReactivoIdx(rIdx)}
                                  className="p-1 text-stone-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors cursor-pointer"
                                  title="Eliminar este reactivo"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <p className="text-xs sm:text-sm font-bold text-stone-900 leading-snug">
                          {r.pregunta}
                        </p>

                        {/* Opciones */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                          {r.opciones.map((opt, oIdx) => {
                            const isCorrect = oIdx === correctIdx;
                            const letra = String.fromCharCode(97 + oIdx).toUpperCase();

                            return (
                              <div
                                key={oIdx}
                                className={`p-2 rounded-lg text-xs border flex items-start gap-2 transition-all ${
                                  isCorrect
                                    ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                                    : 'bg-white border-stone-200 text-stone-700'
                                }`}
                              >
                                <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold ${
                                  isCorrect ? 'bg-emerald-600 text-white' : 'bg-stone-100 text-stone-600 border border-stone-300'
                                }`}>
                                  {letra}
                                </span>
                                <span className="line-clamp-2">{opt}</span>
                              </div>
                            );
                          })}
                        </div>

                        {/* Explicación / Fundamentación Pedagógica */}
                        {r.explicacion && (
                          <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-2 text-[11px] text-amber-950">
                            <strong className="text-amber-900">Fundamentación Pedagógica:</strong> {r.explicacion}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {currentFicha.banco_reactivos.length === 0 && (
                    <div className="text-center py-8 bg-white border border-dashed border-stone-300 rounded-xl p-4">
                      <p className="text-xs font-bold text-stone-700">No hay reactivos registrados en esta academia aún.</p>
                      {effectiveIsEditor && (
                        <>
                          <p className="text-[11px] text-stone-500 mt-1">
                            Haz clic en &quot;+ Nuevo Reactivo&quot; para agregar preguntas o en &quot;Restablecer&quot; para cargar las oficiales.
                          </p>
                          <button
                            type="button"
                            onClick={handleAbrirNuevoReactivo}
                            className="mt-3 px-3 py-1.5 bg-[#721B32] text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Agregar Primer Reactivo
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Official Signatures */}
            <div className="pt-8 border-t border-stone-300 grid grid-cols-1 sm:grid-cols-2 gap-8 text-center text-xs">
              <div className="space-y-1">
                <div className="border-b border-stone-400 w-44 mx-auto mb-2"></div>
                <div className="font-bold text-stone-900">{currentFicha.presidente_academia}</div>
                <div className="text-stone-500">Presidente(a) de Academia</div>
              </div>
              <div className="space-y-1">
                <div className="border-b border-stone-400 w-44 mx-auto mb-2"></div>
                <div className="font-bold text-stone-900">Mtro. José Luis Rodríguez Arredondo</div>
                <div className="text-stone-500">Subdirector Académico CETis 7</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subtab 3: Circular Oficial DGETI */}
      {subTab === 'circular' && (
        <div className="space-y-6">
          <div className="no-print bg-white p-3.5 sm:p-4 rounded-xl border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs text-stone-600 font-medium">Documento normativo emitido por la Subdirección Académica del plantel</span>
            <div className="flex flex-wrap items-center gap-2">
              {effectiveIsEditor && (
                <button
                  onClick={handleSaveOficio}
                  className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Guardar Oficio
                </button>
              )}
              <button
                onClick={() => window.print()}
                className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir Circular
              </button>
            </div>
          </div>

          {/* Official Letterhead Circular */}
          <div className="bg-white rounded-2xl border-2 border-stone-300 p-4 sm:p-10 max-w-3xl mx-auto shadow-sm print-shadow-none print-border print-break-inside-avoid">
            {/* SEP / SEMS / DGETI Letterhead */}
            <div className="border-b-2 border-[#721B32] pb-4 mb-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] sm:text-xs font-bold text-stone-700">
                <span>SECRETARÍA DE EDUCACIÓN PÚBLICA</span>
                <span>SUBSECRETARÍA DE EDUCACIÓN MEDIA SUPERIOR</span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] sm:text-xs font-semibold text-stone-600 mt-1">
                <span>DGETI CIUDAD DE MÉXICO</span>
                <span>PLANTEL CETis No. 7 "MIGUEL LERDO DE TEJADA"</span>
              </div>
            </div>

            {/* Clave de Oficio & Asunto */}
            <div className="space-y-2 text-xs mb-6">
              <div className="flex justify-end">
                <div className="text-right">
                  <div className="font-mono-code font-bold text-stone-900">OFICIO NÚM: {oficio.clave_oficio}</div>
                  <div className="text-stone-600">{oficio.lugar_fecha}</div>
                </div>
              </div>
              <div className="p-3 bg-stone-50 rounded border border-stone-200 font-semibold text-stone-900">
                ASUNTO: {oficio.asunto}
              </div>
              <div className="font-bold text-stone-900 pt-2">
                {oficio.destinatarios}
                <div className="font-normal text-stone-600">P R E S E N T E S :</div>
              </div>
            </div>

            {/* Circular Body Paragraphs */}
            <div className="space-y-4 text-xs md:text-sm text-stone-800 leading-relaxed text-justify">
              {oficio.cuerpo.map((parrafo, idx) => (
                <p key={idx}>{parrafo}</p>
              ))}
            </div>

            {/* Closing & Signatures */}
            <div className="pt-10 space-y-8 text-center text-xs">
              <div className="font-serif-institutional italic font-semibold text-stone-700">
                "La Educación Técnica es Fuerza y Transformación"
              </div>

              <div className="max-w-xs mx-auto">
                <div className="border-b border-stone-400 mb-2"></div>
                <div className="font-bold text-stone-900">{oficio.firmante_nombre}</div>
                <div className="text-stone-600">{oficio.firmante_cargo}</div>
              </div>

              <div className="text-[10px] text-stone-400 font-mono-code border-t border-stone-200 pt-3">
                {oficio.sello_oficial}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subtab 4: Padrón Estudiantil & Validaciones */}
      {subTab === 'padron' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="no-print bg-white p-4 rounded-xl border border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <input
                type="text"
                placeholder="Buscar por nombre o Núm. Control..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="px-3 py-2 sm:py-1.5 text-base sm:text-xs border border-stone-300 rounded-lg w-full sm:w-64 bg-stone-50 focus:bg-white"
              />
              <span className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-50 text-amber-900 border border-amber-200 whitespace-nowrap">
                Turno Matutino
              </span>
              <select
                value={filterGrupo}
                onChange={e => setFilterGrupo(e.target.value)}
                className="px-2.5 py-2 sm:py-1.5 text-base sm:text-xs border border-stone-300 rounded-lg bg-stone-50 font-mono-code"
              >
                <option value="TODOS">Todos los Grupos (1°A - 1°H)</option>
                {GRUPOS_PRIMER_SEMESTRE.map(grupo => (
                  <option key={grupo} value={grupo}>
                    {grupo}
                  </option>
                ))}
              </select>
              <select
                value={filterTutor}
                onChange={e => setFilterTutor(e.target.value)}
                className="px-2.5 py-2 sm:py-1.5 text-base sm:text-xs border border-stone-300 rounded-lg bg-stone-50"
              >
                <option value="TODOS">Firma Tutor: Todos</option>
                <option value="VERIFICADOS">✓ Tutores Firmados</option>
                <option value="PENDIENTES">⚠️ Pendientes de Firma</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
              <div className="text-xs text-stone-500 font-mono-code whitespace-nowrap">
                Mostrando {filteredEstudiantes.length} de {estudiantes.length} alumnos ({tutoresVerificadosCount} tutores verificados)
              </div>
              {effectiveIsAdmin && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setModoInicialRespaldo('respaldar');
                      setMostrarModalRespaldo(true);
                    }}
                    className="px-2.5 py-1 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                    title="Descargar respaldo de alumnos"
                  >
                    <Download className="w-3 h-3 text-stone-600" />
                    <span>Respaldar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModoInicialRespaldo('reiniciar');
                      setMostrarModalRespaldo(true);
                    }}
                    className="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                    title="Reiniciar padrón de alumnos"
                  >
                    <RotateCcw className="w-3 h-3 text-red-600" />
                    <span>Reiniciar</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {isPasswordReadOnlySession && filteredEstudiantes.some(e => e.grupo === 'Pendiente de sincronización') && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-2.5 text-xs">
              Algunos registros antiguos están pendientes de sincronización de nombre/grupo. Se completarán automáticamente en cuanto ingrese un administrador o el estudiante a la plataforma.
            </div>
          )}

          {/* Table */}
          <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase text-[10px] tracking-wider font-semibold">
                  <tr>
                    <th className="p-3">Núm. Control</th>
                    <th className="p-3">Estudiante</th>
                    <th className="p-3">Grupo (Matutino)</th>
                    <th className="p-3">Tutor Legal & Firma</th>
                    <th className="p-3">Avance (100%)</th>
                    <th className="p-3">Token Generado</th>
                    <th className="p-3">Carrera Sugerida</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {filteredEstudiantes.map(est => {
                    const prog = dbSnapshot.progresos[est.num_control] || getProgresoVirtual(est.num_control);
                    const evalVoc = dbSnapshot.evaluaciones[est.num_control] || null;
                    const isVirtualDone = prog.estatus_fase_virtual === 'COMPLETADO';
                    const isTutorOk = est.tutor?.verificado;

                    return (
                      <tr key={est.num_control} className="hover:bg-stone-50/60 transition-colors">
                        <td className="p-3 font-mono-code font-bold text-stone-900">{est.num_control}</td>
                        <td className="p-3">
                          <div className="font-medium text-stone-900">{est.nombre_completo}</div>
                          {!isPasswordReadOnlySession && est.telefono_alumno && (
                            <div className="text-[10px] text-stone-500 font-mono-code">Tel: {est.telefono_alumno}</div>
                          )}
                        </td>
                        <td className="p-3 text-stone-600 font-mono-code">{est.grupo} · Matutino</td>
                        <td className="p-3">
                          <div className="font-medium text-stone-900">
                            {est.tutor?.nombre_tutor || 'No asignado'}
                            {est.tutor?.parentesco && est.tutor?.nombre_tutor && est.tutor.nombre_tutor !== 'Pendiente de sincronización' ? (
                              <span className="text-[10px] font-normal text-stone-500"> ({est.tutor.parentesco})</span>
                            ) : null}
                          </div>
                          {est.tutor?.correo_tutor ? (
                            <div className="font-mono-code text-[11px] text-stone-500">{est.tutor.correo_tutor}</div>
                          ) : !isPasswordReadOnlySession ? (
                            <div className="font-mono-code text-[11px] text-stone-500">Sin correo</div>
                          ) : null}
                          <div className="mt-1">
                            {isTutorOk ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                Firmado & Verificado
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                <AlertCircle className="w-2.5 h-2.5 text-amber-600" />
                                Bloquea Impresión de Pase
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            isVirtualDone ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}>
                            {prog.porcentaje_virtual}% ({isVirtualDone ? 'Completado' : 'Pendiente'})
                          </span>
                        </td>
                        <td className="p-3 font-mono-code text-[11px] text-stone-700">
                          {prog.clave_unica_token || <span className="text-stone-400">Sin emitir</span>}
                        </td>
                        <td className="p-3 font-semibold text-stone-800">
                          <div className="capitalize">
                            {evalVoc?.carrera_sugerida || 'En evaluación'}
                          </div>
                          {evalVoc && (
                            <button
                              type="button"
                              onClick={() => {
                                const latestEval = getDbStoreSnapshot().evaluaciones[est.num_control] || evalVoc;
                                setAlumnoInspeccionVocacional({
                                  estudiante: est,
                                  evaluacion: latestEval
                                });
                              }}
                              className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#721B32]/10 hover:bg-[#721B32]/20 text-[#721B32] text-[10px] font-bold transition-colors cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              Ver Test (40)
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredEstudiantes.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-stone-500">
                        <div className="max-w-sm mx-auto space-y-2">
                          <Users className="w-8 h-8 text-stone-300 mx-auto" />
                          <div className="font-bold text-stone-700 text-sm">No hay alumnos en el padrón</div>
                          <p className="text-xs text-stone-500">
                            Actualmente el padrón contiene 0 alumnos. Puedes registrar nuevos alumnos desde el formulario de registro o restaurar los datos en "Respaldar y Reiniciar".
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Subtab 5: Padrón de Docentes Autorizados por el Administrador */}
      {subTab === 'docentes' && effectiveIsAdmin && (
        <div className="space-y-6">
          {/* Header & KPI Metrics Banner */}
          <div className="bg-white rounded-xl border border-stone-200 p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-4 mb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#721B32] uppercase tracking-wider mb-0.5">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  <span>Control Institucional de Accesos · Dirección Académica</span>
                </div>
                <h3 className="text-lg font-bold text-stone-900">
                  Padrón de Docentes & Personal Autorizado
                </h3>
                <p className="text-xs text-stone-600">
                  Todo profesor con estatus <strong>AUTORIZADO</strong> puede ingresar a Dirección (en modo consulta) autenticándose con el correo de Google registrado aquí.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={dbSnapshot.docentesLoading}
                  onClick={() => {
                    setOnDemandLoadError(null);
                    void cargarDocentesEnNube(true).then(res => {
                      if (!res.success && res.error) setOnDemandLoadError(res.error);
                    });
                  }}
                  className="px-3 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-700 border border-stone-300 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title="Consultar padrón actualizado desde Firebase"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-stone-600 ${dbSnapshot.docentesLoading ? 'animate-spin' : ''}`} />
                  <span>{dbSnapshot.docentesLoading ? 'Actualizando...' : 'Actualizar Padrón'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setModoInicialRespaldo('respaldar');
                    setMostrarModalRespaldo(true);
                  }}
                  className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title="Descargar padrón de docentes en JSON o CSV"
                >
                  <Download className="w-3.5 h-3.5 text-stone-600" />
                  <span>Respaldar Docentes</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setModoInicialRespaldo('reiniciar');
                    setMostrarModalRespaldo(true);
                  }}
                  className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title="Reiniciar catálogo de profesores autorizados"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-red-600" />
                  <span>Reiniciar Docentes</span>
                </button>

                <button
                  type="button"
                  onClick={handleAbrirNuevoDocente}
                  className="px-4 py-2 bg-[#721B32] hover:bg-[#5b1528] text-white rounded-xl text-xs font-bold transition-all shadow-2xs flex items-center gap-2 cursor-pointer shrink-0"
                >
                  <UserPlus className="w-4 h-4 text-amber-300" />
                  <span>+ Dar de Alta Nuevo Profesor</span>
                </button>
              </div>
            </div>

            {onDemandLoadError && (
              <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{onDemandLoadError}</span>
              </div>
            )}

            <div className="mb-4 p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950">
              <strong>Entrada para docentes en Dirección:</strong> Registra o edita el correo real de Google (ej. <span className="font-mono-code">profesor@gmail.com</span>) del maestro y asegúrate de que su estatus sea <strong>AUTORIZADO</strong>. Los cambios administrativos de la plataforma siguen reservados exclusivamente a <span className="font-mono-code font-bold">{BOOTSTRAPPED_ADMIN_EMAIL}</span>.
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200">
                <span className="text-[10px] uppercase font-bold text-stone-500 block">Total Docentes</span>
                <span className="text-xl font-black text-stone-900 font-mono-code">{docentes.length}</span>
                <span className="text-[10px] text-stone-500 block mt-0.5">Registrados en padrón</span>
              </div>
              <div className="p-3.5 bg-emerald-50 rounded-xl border border-emerald-200">
                <span className="text-[10px] uppercase font-bold text-emerald-800 block">Autorizados Activos</span>
                <span className="text-xl font-black text-emerald-950 font-mono-code">
                  {docentes.filter(d => d.estatus_autorizacion === 'AUTORIZADO').length}
                </span>
                <span className="text-[10px] text-emerald-700 block mt-0.5">Activos en padrón</span>
              </div>
              <div className="p-3.5 bg-amber-50 rounded-xl border border-amber-200">
                <span className="text-[10px] uppercase font-bold text-amber-900 block">Pendientes</span>
                <span className="text-xl font-black text-amber-950 font-mono-code">
                  {docentes.filter(d => d.estatus_autorizacion === 'PENDIENTE').length}
                </span>
                <span className="text-[10px] text-amber-800 block mt-0.5">Por validar por Admin</span>
              </div>
              <div className="p-3.5 bg-stone-100 rounded-xl border border-stone-300">
                <span className="text-[10px] uppercase font-bold text-stone-700 block">Jefes de Academia</span>
                <span className="text-xl font-black text-stone-900 font-mono-code">
                  {docentes.filter(d => d.rol === 'Jefe de Academia').length}
                </span>
                <span className="text-[10px] text-stone-500 block mt-0.5">Titulares por especialidad</span>
              </div>
            </div>
          </div>

          {/* Feedback Notices */}
          {copyNotice && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center gap-2 animate-in fade-in">
              <Check className="w-4 h-4 text-blue-600" />
              <span>{copyNotice}</span>
            </div>
          )}

          {docenteSuccessNotice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center gap-2 animate-in fade-in font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{docenteSuccessNotice}</span>
            </div>
          )}

          {/* Modal / Form para Dar de Alta o Editar Profesor */}
          {mostrarModalAltaDocente && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-stone-900/75 backdrop-blur-xs animate-in fade-in overflow-y-auto">
              <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 max-w-lg w-full overflow-hidden flex flex-col max-h-[95dvh] sm:max-h-[90vh] my-auto">
                <div className="bg-[#721B32] text-white px-4 sm:px-5 py-3.5 flex items-center justify-between border-b border-[#5a1527] shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    {editingDocenteId ? (
                      <Edit3 className="w-5 h-5 text-amber-300 shrink-0" />
                    ) : (
                      <UserPlus className="w-5 h-5 text-amber-300 shrink-0" />
                    )}
                    <h3 className="font-bold text-xs sm:text-sm truncate">
                      {editingDocenteId ? 'Editar Profesor / Correo de Acceso' : 'Dar de Alta Nuevo Profesor / Docente'}
                    </h3>
                  </div>
                  <button
                    onClick={() => setMostrarModalAltaDocente(false)}
                    className="p-1 rounded-lg text-stone-200 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleRegistrarDocenteSubmit} className="p-4 sm:p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
                  {docenteFormError && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs sm:text-sm text-red-900 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <div>{docenteFormError}</div>
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-stone-800 mb-1">
                      Nombre Completo del Profesor <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="name"
                      autoCapitalize="words"
                      placeholder="Ej. Ing. Marco Antonio Estrada Ruiz"
                      value={nuevoNombre}
                      onChange={e => setNuevoNombre(e.target.value)}
                      className="w-full px-3.5 py-3 sm:py-2 text-base sm:text-xs border border-stone-300 rounded-xl focus:ring-2 focus:ring-[#721B32] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-stone-800 mb-1">
                        RFC o Clave Servidor Público <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        autoCapitalize="characters"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="Ej. EASM780412HDF"
                        value={nuevoRfc}
                        onChange={e => setNuevoRfc(e.target.value.toUpperCase())}
                        className="w-full px-3.5 py-3 sm:py-2 text-base sm:text-xs font-mono-code border border-stone-300 rounded-xl focus:ring-2 focus:ring-[#721B32] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-stone-800 mb-1">
                        Correo Google / Institucional <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        inputMode="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        placeholder="Ej. profesor.academia@gmail.com"
                        value={nuevoCorreo}
                        onChange={e => setNuevoCorreo(e.target.value)}
                        className="w-full px-3.5 py-3 sm:py-2 text-base sm:text-xs font-mono-code border border-stone-300 rounded-xl focus:ring-2 focus:ring-[#721B32] focus:outline-none"
                      />
                      <span className="text-[10px] text-stone-500 mt-1 block">
                        El docente usará este correo con Google Auth para entrar a Dirección si está AUTORIZADO.
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-stone-800 mb-1">
                        Academia / Especialidad <span className="text-red-600">*</span>
                      </label>
                      <select
                        value={nuevaAcademia}
                        onChange={e => setNuevaAcademia(e.target.value as any)}
                        className="w-full px-3.5 py-3 sm:py-2 text-base sm:text-xs border border-stone-300 rounded-xl bg-white"
                      >
                        <option value="programacion">Programación</option>
                        <option value="comercio">Comercio Internacional y Aduanas</option>
                        <option value="rrhh">Recursos Humanos</option>
                        <option value="cosmetologia">Cosmetología</option>
                        <option value="general">Formación General / Dirección</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-stone-800 mb-1">
                        Rol Académico <span className="text-red-600">*</span>
                      </label>
                      <select
                        value={nuevoRol}
                        onChange={e => setNuevoRol(e.target.value as any)}
                        className="w-full px-3.5 py-3 sm:py-2 text-base sm:text-xs border border-stone-300 rounded-xl bg-white"
                      >
                        <option value="Profesor Titular">Profesor Titular</option>
                        <option value="Jefe de Academia">Jefe de Academia</option>
                        <option value="Tutor Escolar">Tutor Escolar</option>
                        <option value="Subdirector">Subdirector</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-stone-800">
                        Folio / Identificador Interno <span className="text-red-600">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={handleGenerarClaveAleatoria}
                        className="text-xs font-bold text-[#721B32] hover:text-[#501323] flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        Generar folio
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Ej. FOLIO-ACAD-01"
                      value={nuevaClave}
                      onChange={e => setNuevaClave(e.target.value.toUpperCase())}
                      className="w-full px-3.5 py-3 sm:py-2 text-base sm:text-xs font-mono-code font-bold tracking-wider border border-stone-300 rounded-xl focus:ring-2 focus:ring-[#721B32] focus:outline-none"
                    />
                    <span className="text-[10px] text-stone-400 mt-1 block">
                      Folio interno de identificación en el padrón docente y contraseña/PIN de acceso.
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-stone-800 mb-1">
                      Nivel de Permisos en Dirección <span className="text-red-600">*</span>
                    </label>
                    <select
                      value={nuevoNivelAcceso}
                      onChange={e => setNuevoNivelAcceso(e.target.value as 'editor' | 'lector')}
                      className="w-full px-3.5 py-3 sm:py-2 text-base sm:text-xs border border-stone-300 rounded-xl bg-white font-semibold text-stone-900"
                    >
                      <option value="lector">Solo ver / Lector (Consulta)</option>
                      <option value="editor">Editor (Puede modificar fichas, reactivos y circular)</option>
                    </select>
                    <span className="text-[10px] text-stone-500 mt-1 block">
                      El administrador elige si el docente puede editar información o solo consultarla.
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-stone-800 mb-1.5">
                      Estatus de Autorización <span className="text-red-600">*</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setNuevoEstatus('AUTORIZADO')}
                        className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          nuevoEstatus === 'AUTORIZADO'
                            ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs ring-2 ring-emerald-600/30'
                            : 'bg-white text-emerald-900 border-stone-300 hover:bg-stone-50'
                        }`}
                      >
                        ✓ AUTORIZADO (Acceso Dirección)
                      </button>
                      <button
                        type="button"
                        onClick={() => setNuevoEstatus('PENDIENTE')}
                        className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          nuevoEstatus === 'PENDIENTE'
                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs ring-2 ring-amber-500/30'
                            : 'bg-white text-amber-900 border-stone-300 hover:bg-stone-50'
                        }`}
                      >
                        ⚠️ PENDIENTE (Validación)
                      </button>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-stone-200 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setMostrarModalAltaDocente(false)}
                      className="w-full sm:w-auto px-4 py-3 sm:py-2 border border-stone-300 text-stone-700 rounded-xl font-bold hover:bg-stone-50 cursor-pointer text-center text-xs"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={savingAction}
                      className="w-full sm:w-auto px-5 py-3 sm:py-2 bg-[#721B32] hover:bg-[#5b1528] active:bg-[#4a1020] disabled:opacity-60 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer text-sm sm:text-xs"
                    >
                      <Check className="w-4 h-4" />
                      {editingDocenteId ? 'Guardar Cambios' : 'Registrar Profesor'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Search & Filter Bar */}
          <div className="bg-white p-4 rounded-xl border border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative w-full sm:w-64">
                <input
                  type="text"
                  placeholder="Buscar docente por nombre o RFC..."
                  value={searchDocente}
                  onChange={e => setSearchDocente(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 sm:py-1.5 text-base sm:text-xs border border-stone-300 rounded-lg bg-stone-50 focus:bg-white focus:outline-none"
                />
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-3 sm:top-2.5" />
              </div>

              <select
                value={filterDocenteAcademia}
                onChange={e => setFilterDocenteAcademia(e.target.value)}
                className="px-2.5 py-2 sm:py-1.5 text-base sm:text-xs border border-stone-300 rounded-lg bg-stone-50"
              >
                <option value="TODAS">Todas las Academias</option>
                <option value="programacion">Programación</option>
                <option value="comercio">Comercio Internacional y Aduanas</option>
                <option value="rrhh">Recursos Humanos</option>
                <option value="cosmetologia">Cosmetología</option>
                <option value="general">Formación General / Dir.</option>
              </select>

              <select
                value={filterDocenteEstatus}
                onChange={e => setFilterDocenteEstatus(e.target.value)}
                className="px-2.5 py-2 sm:py-1.5 text-base sm:text-xs border border-stone-300 rounded-lg bg-stone-50"
              >
                <option value="TODOS">Todos los Estatus</option>
                <option value="AUTORIZADO">✓ AUTORIZADOS</option>
                <option value="PENDIENTE">⚠️ PENDIENTES</option>
                <option value="REVOCADO">⛔ REVOCADOS</option>
              </select>
            </div>

            <span className="text-stone-500 font-mono-code">
              Mostrando {docentesFiltrados.length} de {docentes.length} profesores
            </span>
          </div>

          {/* Data Table */}
          <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase text-[10px] tracking-wider font-semibold">
                  <tr>
                    <th className="p-3">RFC / ID</th>
                    <th className="p-3">Nombre del Profesor</th>
                    <th className="p-3">Academia & Rol</th>
                    <th className="p-3">Nivel de Acceso</th>
                    <th className="p-3">Folio Interno</th>
                    <th className="p-3">Estatus Autorización</th>
                    <th className="p-3 text-right">Acciones de Administrador</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {docentesFiltrados.map(doc => {
                    const isVisible = docenteClaveVisibleId === doc.id;
                    const isAutorizado = doc.estatus_autorizacion === 'AUTORIZADO';
                    const isPendiente = doc.estatus_autorizacion === 'PENDIENTE';
                    const isRevocado = doc.estatus_autorizacion === 'REVOCADO';

                    return (
                      <tr key={doc.id} className="hover:bg-stone-50/60 transition-colors">
                        <td className="p-3">
                          <div className="font-mono-code font-bold text-stone-900">{doc.rfc}</div>
                          <div className="text-[10px] text-stone-400 font-mono-code">{doc.id}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-stone-900">{doc.nombre_completo}</div>
                          <div className="text-[11px] font-mono-code text-stone-500">{doc.correo_institucional}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-stone-800 capitalize">
                            {doc.academia === 'rrhh' ? 'Recursos Humanos' : doc.academia}
                          </div>
                          <div className="text-[10px] text-stone-500">{doc.rol}</div>
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {doc.nivel_acceso === 'editor' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                <Edit3 className="w-3 h-3 text-amber-700" />
                                Editor (Modifica)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-900 border border-blue-300">
                                <Eye className="w-3 h-3 text-blue-700" />
                                Lector (Solo Ver)
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={savingAction}
                              onClick={() => void handleCambiarNivelAccesoDocenteClick(doc.id, doc.nivel_acceso === 'editor' ? 'lector' : 'editor')}
                              className="px-1.5 py-0.5 bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 rounded text-[10px] font-medium transition-colors cursor-pointer"
                              title={doc.nivel_acceso === 'editor' ? 'Cambiar a Lector (solo ver)' : 'Cambiar a Editor (puede modificar)'}
                            >
                              Cambiar
                            </button>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-code font-bold bg-stone-100 px-2 py-1 rounded border border-stone-200 text-stone-900">
                              {isVisible ? doc.clave_acceso : '••••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => setDocenteClaveVisibleId(isVisible ? null : doc.id)}
                              className="p-1 text-stone-400 hover:text-stone-700 rounded cursor-pointer"
                              title={isVisible ? 'Ocultar folio' : 'Ver folio'}
                            >
                              {isVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopiarClave(doc.clave_acceso)}
                              className="p-1 text-stone-400 hover:text-stone-700 rounded cursor-pointer"
                              title="Copiar folio"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="p-3">
                          {isAutorizado && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                              <ShieldCheck className="w-3 h-3 text-emerald-600" />
                              AUTORIZADO
                            </span>
                          )}
                          {isPendiente && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                              <AlertCircle className="w-3 h-3 text-amber-600" />
                              PENDIENTE
                            </span>
                          )}
                          {isRevocado && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-red-100 text-red-900 border border-red-300">
                              <Lock className="w-3 h-3 text-red-600" />
                              REVOCADO
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={savingAction}
                              onClick={() => handleAbrirEditarDocente(doc)}
                              className="px-2 py-1 bg-white hover:bg-stone-100 text-stone-700 border border-stone-300 rounded text-[10px] font-bold transition-colors cursor-pointer flex items-center gap-1"
                              title="Editar datos o correo Google del docente"
                            >
                              <Edit3 className="w-3 h-3" />
                              Editar
                            </button>
                            {!isAutorizado && (
                              <button
                                type="button"
                                disabled={savingAction}
                                onClick={() => void handleCambiarEstatusDocenteClick(doc.id, 'AUTORIZADO')}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold transition-colors cursor-pointer flex items-center gap-1"
                                title="Aprobar acceso a Dirección"
                              >
                                <Check className="w-3 h-3" />
                                Autorizar
                              </button>
                            )}
                            {!isPendiente && (
                              <button
                                type="button"
                                disabled={savingAction}
                                onClick={() => void handleCambiarEstatusDocenteClick(doc.id, 'PENDIENTE')}
                                className="px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded text-[10px] font-bold transition-colors cursor-pointer"
                                title="Marcar como pendiente"
                              >
                                Pendiente
                              </button>
                            )}
                            {!isRevocado && (
                              <button
                                type="button"
                                disabled={savingAction}
                                onClick={() => void handleCambiarEstatusDocenteClick(doc.id, 'REVOCADO')}
                                className="px-2 py-1 bg-red-100 hover:bg-red-200 text-red-900 border border-red-300 rounded text-[10px] font-bold transition-colors cursor-pointer"
                                title="Revocar acceso"
                              >
                                Revocar
                              </button>
                            )}
                            {confirmDeleteDocenteId === doc.id ? (
                              <div className="flex items-center gap-1 bg-red-50 border border-red-300 px-1.5 py-0.5 rounded text-[10px] ml-1">
                                <button
                                  type="button"
                                  disabled={savingAction}
                                  onClick={() => void handleEliminarDocenteConfirmado(doc.id)}
                                  className="px-1.5 py-0.5 bg-red-700 text-white rounded font-bold cursor-pointer"
                                >
                                  Eliminar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDocenteId(null)}
                                  className="px-1.5 py-0.5 bg-white border border-stone-300 text-stone-700 rounded cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDocenteId(doc.id)}
                                className="p-1 text-stone-400 hover:text-red-700 rounded transition-colors cursor-pointer ml-1"
                                title="Eliminar de padrón"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {docentesFiltrados.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-stone-500">
                        <div className="max-w-sm mx-auto space-y-2">
                          <ShieldCheck className="w-8 h-8 text-stone-300 mx-auto" />
                          <div className="font-bold text-stone-700 text-sm">No hay profesores registrados en el padrón</div>
                          <p className="text-xs text-stone-500">
                            Usa el botón "+ Dar de Alta Nuevo Profesor" para registrar personal o restaura el catálogo oficial con los 4 profesores de academia.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Subtab 6: Registro en Línea de Cuentas Google Autenticadas */}
      {subTab === 'accesos' && effectiveIsAdmin && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-stone-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#721B32] uppercase tracking-wider mb-0.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Auditoría en Tiempo Real · Firebase Firestore</span>
                </div>
                <h4 className="text-base sm:text-lg font-bold text-stone-900">
                  Bitácora de Cuentas Autenticadas con Google
                </h4>
                <p className="text-xs text-stone-600 mt-0.5">
                  Registra cada cuenta de Google que ingresa en Google AI Studio o en <span className="font-mono-code font-semibold">feriac7.vercel.app</span>.
                  El permiso de administrador para realizar cambios es exclusivo de{' '}
                  <strong className="font-mono-code text-[#721B32]">{BOOTSTRAPPED_ADMIN_EMAIL}</strong>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={dbSnapshot.accesosLoading}
                  onClick={() => {
                    setOnDemandLoadError(null);
                    void cargarAccesosGoogleEnNube(true).then(res => {
                      if (!res.success && res.error) setOnDemandLoadError(res.error);
                    });
                  }}
                  className="px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 border border-stone-300 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${dbSnapshot.accesosLoading ? 'animate-spin' : ''}`} />
                  <span>{dbSnapshot.accesosLoading ? 'Cargando...' : 'Actualizar Bitácora'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCSVAccesosGoogle}
                  className="px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar Bitácora (.CSV)</span>
                </button>
              </div>
            </div>

            {onDemandLoadError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{onDemandLoadError}</span>
              </div>
            )}

            {!dbSnapshot.isAdmin ? (
              <div className="p-5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 flex items-start gap-3">
                <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-bold text-sm">Acceso Restringido al Administrador Único</strong>
                  <p className="mt-1">
                    Por seguridad en las reglas de Firestore, la bitácora completa de cuentas Google autenticadas solo puede consultarse iniciando sesión con{' '}
                    <span className="font-mono-code font-bold">{BOOTSTRAPPED_ADMIN_EMAIL}</span>.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200">
                    <div className="text-[11px] uppercase tracking-wider text-stone-500 font-semibold">
                      Cuentas Google Registradas
                    </div>
                    <div className="text-2xl font-bold font-mono-code text-stone-900 mt-1">
                      {dbSnapshot.accesosGoogle.length}
                    </div>
                  </div>

                  <div className="p-3.5 bg-blue-50 rounded-xl border border-blue-200">
                    <div className="text-[11px] uppercase tracking-wider text-blue-800 font-semibold">
                      Total Inicios Registrados
                    </div>
                    <div className="text-2xl font-bold font-mono-code text-blue-900 mt-1">
                      {dbSnapshot.accesosGoogle.reduce((sum, acc) => sum + (acc.total_accesos || 0), 0)}
                    </div>
                  </div>

                  <div className="p-3.5 bg-emerald-50 rounded-xl border border-emerald-200">
                    <div className="text-[11px] uppercase tracking-wider text-emerald-800 font-semibold">
                      Desde feriac7.vercel.app
                    </div>
                    <div className="text-2xl font-bold font-mono-code text-emerald-900 mt-1">
                      {dbSnapshot.accesosGoogle.filter(a => (a.ultimo_origen || '').toLowerCase().includes('vercel.app')).length}
                    </div>
                  </div>

                  <div className="p-3.5 bg-[#721B32]/5 rounded-xl border border-[#721B32]/20">
                    <div className="text-[11px] uppercase tracking-wider text-[#721B32] font-semibold">
                      Administrador Único
                    </div>
                    <div className="text-xs font-bold font-mono-code text-[#721B32] mt-2 truncate" title={BOOTSTRAPPED_ADMIN_EMAIL}>
                      {BOOTSTRAPPED_ADMIN_EMAIL}
                    </div>
                  </div>
                </div>

                {/* Search & Origin Filter */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      value={searchAccesos}
                      onChange={e => setSearchAccesos(e.target.value)}
                      placeholder="Buscar por correo Gmail, nombre o UID..."
                      className="w-full pl-8 pr-3 py-2 sm:py-1.5 text-base sm:text-xs border border-stone-300 rounded-lg bg-stone-50 focus:bg-white"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={filterAccesosOrigen}
                      onChange={e => setFilterAccesosOrigen(e.target.value as 'TODOS' | 'VERCEL' | 'AISTUDIO' | 'ADMIN')}
                      className="px-2.5 py-2 sm:py-1.5 text-base sm:text-xs border border-stone-300 rounded-lg bg-stone-50"
                    >
                      <option value="TODOS">Todos los orígenes</option>
                      <option value="VERCEL">Solo feriac7.vercel.app</option>
                      <option value="AISTUDIO">Solo Google AI Studio / Otros</option>
                      <option value="ADMIN">Solo Administrador Único</option>
                    </select>
                    <span className="text-xs font-mono-code text-stone-500 whitespace-nowrap">
                      {filteredAccesosGoogle.length} cuentas
                    </span>
                  </div>
                </div>

                {/* Table */}
                <div className="border border-stone-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase text-[10px] tracking-wider font-semibold">
                        <tr>
                          <th className="p-3">Usuario Google</th>
                          <th className="p-3">Correo Electrónico</th>
                          <th className="p-3">Rol</th>
                          <th className="p-3">Accesos</th>
                          <th className="p-3">Último Ingreso</th>
                          <th className="p-3">Origen / Historial Reciente</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200">
                        {filteredAccesosGoogle.map(acc => (
                          <tr key={acc.uid} className="hover:bg-stone-50/60 transition-colors">
                            <td className="p-3">
                              <div className="flex items-center gap-2.5">
                                {acc.foto_url ? (
                                  <img
                                    src={acc.foto_url}
                                    alt={acc.nombre_google}
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-8 rounded-full border border-stone-200 shrink-0 object-cover"
                                  />
                                ) : (
                                  <div className="w-8 h-8 rounded-full bg-stone-200 text-stone-700 font-bold flex items-center justify-center shrink-0">
                                    {(acc.nombre_google || acc.email || '?')[0].toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold text-stone-900 truncate max-w-[180px]">
                                    {acc.nombre_google || 'Sin nombre'}
                                  </div>
                                  <div className="text-[10px] font-mono-code text-stone-400 truncate max-w-[180px]" title={acc.uid}>
                                    UID: {acc.uid.slice(0, 12)}...
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="p-3 font-mono-code text-stone-800">{acc.email}</td>
                            <td className="p-3">
                              {acc.es_admin ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-[#721B32] text-white">
                                  <ShieldCheck className="w-3 h-3 text-amber-300" />
                                  ADMIN ÚNICO
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-stone-100 text-stone-700 border border-stone-200">
                                  Usuario Google
                                </span>
                              )}
                            </td>
                            <td className="p-3 font-mono-code font-bold text-stone-900">
                              {acc.total_accesos}
                            </td>
                            <td className="p-3 text-[11px] text-stone-700">
                              <div className="flex items-center gap-1 font-mono-code">
                                <Clock className="w-3 h-3 text-stone-400" />
                                <span>{new Date(acc.ultimo_acceso).toLocaleString('es-MX')}</span>
                              </div>
                              <div className="text-[10px] text-stone-400 font-mono-code mt-0.5">
                                1.°: {new Date(acc.primer_acceso).toLocaleDateString('es-MX')}
                              </div>
                            </td>
                            <td className="p-3">
                              <div className="text-[11px] font-mono-code text-stone-800 truncate max-w-[240px]" title={acc.ultimo_origen}>
                                {acc.ultimo_origen || 'web'}
                              </div>
                              {acc.historial_reciente && acc.historial_reciente.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {acc.historial_reciente.slice(-3).reverse().map((ev, i) => (
                                    <span
                                      key={i}
                                      className="text-[9px] font-mono-code px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-600"
                                      title={`${ev.metodo} · ${ev.origen}`}
                                    >
                                      {ev.metodo === 'login_interactivo' ? 'Login' : 'Sesión'} ·{' '}
                                      {new Date(ev.fecha_iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                        {filteredAccesosGoogle.length === 0 && (
                          <tr>
                            <td colSpan={6} className="p-8 text-center text-stone-500">
                              <div className="max-w-sm mx-auto space-y-1.5">
                                <Globe className="w-8 h-8 text-stone-300 mx-auto" />
                                <div className="font-bold text-stone-700 text-sm">
                                  Sin registros de acceso coincidentes
                                </div>
                                <p className="text-xs text-stone-500">
                                  Cada usuario que inicie sesión con su cuenta Google quedará registrado automáticamente aquí en tiempo real.
                                </p>
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal para Crear / Editar Reactivo del Banco de Preguntas */}
      {modalReactivoOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-stone-200 overflow-hidden my-auto max-h-[94dvh] flex flex-col animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 bg-gradient-to-r from-stone-900 to-[#721B32] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center font-bold text-sm">
                  {editandoReactivoIndex === null ? '+' : <Edit3 className="w-4 h-4" />}
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base leading-tight">
                    {editandoReactivoIndex === null ? 'Agregar Nuevo Reactivo' : `Editar Reactivo #${editandoReactivoIndex + 1}`}
                  </h3>
                  <p className="text-[11px] text-amber-200 font-medium">
                    {currentFicha.nombre_especialidad}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalReactivoOpen(false)}
                className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleGuardarReactivoSubmit} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto flex-1">
              {reactivoError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{reactivoError}</span>
                </div>
              )}

              {/* Pregunta */}
              <div>
                <label className="font-bold text-stone-900 block mb-1">
                  Texto de la Pregunta / Reactivo: *
                </label>
                <textarea
                  rows={3}
                  value={reactivoPregunta}
                  onChange={e => setReactivoPregunta(e.target.value)}
                  placeholder="Ej: ¿Cuál es el objetivo principal de la especialidad de Programación en el CETis No. 7?"
                  className="w-full p-2.5 text-base sm:text-sm border border-stone-300 rounded-lg bg-stone-50 focus:bg-white focus:ring-1 focus:ring-[#721B32] font-medium"
                  required
                />
              </div>

              {/* Opciones de respuesta */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bold text-stone-900 block">
                    Opciones de Respuesta: *
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-900 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reactivoEsInformativo}
                      onChange={e => setReactivoEsInformativo(e.target.checked)}
                      className="w-3.5 h-3.5 text-indigo-700 rounded"
                    />
                    <span>Reactivo informativo (0 pts · No penaliza)</span>
                  </label>
                </div>

                <div className="space-y-2">
                  {reactivoOpciones.map((opt, idx) => {
                    const letra = String.fromCharCode(97 + idx); // 'a', 'b', 'c', 'd'
                    const isSelected = !reactivoEsInformativo && reactivoCorrecta === letra;

                    return (
                      <div
                        key={idx}
                        className={`p-2 rounded-xl border flex items-center gap-2.5 transition-all ${
                          isSelected ? 'bg-emerald-50/80 border-emerald-400' : 'bg-stone-50 border-stone-200'
                        }`}
                      >
                        {/* Radio selector */}
                        {!reactivoEsInformativo ? (
                          <label className="flex items-center gap-1.5 cursor-pointer shrink-0">
                            <input
                              type="radio"
                              name="correct_answer"
                              checked={isSelected}
                              onChange={() => setReactivoCorrecta(letra as any)}
                              className="w-4 h-4 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                            />
                            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                              isSelected ? 'bg-emerald-600 text-white' : 'bg-stone-200 text-stone-700'
                            }`}>
                              {letra.toUpperCase()}
                            </span>
                          </label>
                        ) : (
                          <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold bg-indigo-100 text-indigo-800 shrink-0">
                            {letra.toUpperCase()}
                          </span>
                        )}

                        {/* Text input */}
                        <input
                          type="text"
                          value={opt}
                          onChange={e => {
                            const updated = [...reactivoOpciones];
                            updated[idx] = e.target.value;
                            setReactivoOpciones(updated);
                          }}
                          placeholder={`Opción ${letra.toUpperCase()}...`}
                          className="flex-1 p-2.5 sm:p-2 text-base sm:text-xs border border-stone-300 rounded-lg bg-white min-w-0"
                        />

                        {/* Remove option button (if > 2) */}
                        {reactivoOpciones.length > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              const updated = reactivoOpciones.filter((_, i) => i !== idx);
                              setReactivoOpciones(updated);
                              if (reactivoCorrecta === letra && updated.length > 0) {
                                setReactivoCorrecta('a');
                              }
                            }}
                            className="p-1 text-stone-400 hover:text-red-700 cursor-pointer"
                            title="Quitar opción"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {reactivoOpciones.length < 4 && (
                  <button
                    type="button"
                    onClick={() => setReactivoOpciones([...reactivoOpciones, ''])}
                    className="text-[11px] font-bold text-[#721B32] hover:underline flex items-center gap-1 pt-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Agregar Opción D
                  </button>
                )}
              </div>

              {/* Fundamentación / Explicación */}
              <div>
                <label className="font-bold text-stone-900 block mb-1">
                  Fundamentación Pedagógica / Retroalimentación al Alumno:
                </label>
                <textarea
                  rows={2}
                  value={reactivoExplicacion}
                  onChange={e => setReactivoExplicacion(e.target.value)}
                  placeholder="Explica brevemente por qué esta es la respuesta correcta para que el alumno aprenda al resolver el quiz."
                  className="w-full p-2.5 sm:p-2 text-base sm:text-xs border border-stone-300 rounded-lg bg-stone-50 focus:bg-white"
                />
              </div>

              {/* Modal Buttons */}
              <div className="pt-3 border-t border-stone-200 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalReactivoOpen(false)}
                  className="min-h-[44px] sm:min-h-0 px-4 py-2 border border-stone-300 rounded-xl text-stone-700 font-semibold hover:bg-stone-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-[#721B32] hover:bg-[#5b1528] text-white rounded-xl font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{editandoReactivoIndex === null ? 'Guardar Reactivo' : 'Actualizar Reactivo'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Institucional para Respaldar, Reiniciar y Restaurar Alumnos y Docentes */}
      <BackupAndResetModal
        isOpen={mostrarModalRespaldo}
        onClose={() => setMostrarModalRespaldo(false)}
        onDataChanged={handleDataChanged}
        initialMode={modoInicialRespaldo}
      />

      {/* Modal de Consulta Individual de Resultados Vocacionales (40 Reactivos) */}
      {alumnoInspeccionVocacional && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-stone-900/70 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-[#721B32] text-white p-4 flex items-center justify-between shrink-0">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-amber-200 font-bold">
                  Expediente Vocacional Individual · CETis No. 7
                </div>
                <h4 className="text-base font-bold">
                  {alumnoInspeccionVocacional.estudiante.nombre_completo} ·{' '}
                  <span className="font-mono-code text-amber-200">
                    {alumnoInspeccionVocacional.estudiante.num_control}
                  </span>
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setAlumnoInspeccionVocacional(null)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-5">
              {alumnoInspeccionVocacional.evaluacion ? (
                <>
                  <VocationalResultDetails
                    evaluacion={alumnoInspeccionVocacional.evaluacion}
                    nombreAlumno={`${alumnoInspeccionVocacional.estudiante.nombre_completo} (${alumnoInspeccionVocacional.estudiante.grupo})`}
                    compact
                  />
                  <VocationalRadar evaluacion={alumnoInspeccionVocacional.evaluacion} />
                </>
              ) : (
                <div className="p-6 text-center text-xs text-stone-600 bg-stone-50 rounded-xl border border-stone-200">
                  Este alumno aún no registra resultados del Test de Orientación Vocacional.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
