const WEBAPP_URL = "https://script.google.com/macros/s/AKfycbxCDVd23uw_jtkgm9-bC6iNXM3IJM2fyaYQwvYQQMajGeKwKgjrKsUzpDlJCROp3kp1qA/exec"; // Pega la URL completa de tu web app aquí
const APP_TOKEN = "SST2025"; // El token debe ser idéntico al del backend
const ADMIN_EMAIL = "diego.sst.data@gmail.com";

const form = document.getElementById('inspection-form');
const steps = document.querySelectorAll('.form-step');
const submitBtn = document.getElementById('submit-btn');
const formMessage = document.getElementById('form-message');
let currentStep = 0;

// Navegación del formulario
function showStep(stepIndex) {
    steps.forEach((step, index) => {
        step.classList.toggle('active', index === stepIndex);
    });
}

document.querySelectorAll('.next-step-btn').forEach(button => {
    button.addEventListener('click', () => {
        // Validar campos del paso actual antes de avanzar
        const currentStepEl = steps[currentStep];
        const inputs = currentStepEl.querySelectorAll('input[required], select[required], textarea[required]');
        let isValid = true;
        inputs.forEach(input => {
            if (!input.value) {
                isValid = false;
                input.style.borderColor = 'red';
            } else {
                input.style.borderColor = '';
            }
        });
        if (isValid) {
            currentStep++;
            showStep(currentStep);
        } else {
            showMessage("Por favor, complete todos los campos requeridos.", 'error');
        }
    });
});

document.querySelectorAll('.prev-step-btn').forEach(button => {
    button.addEventListener('click', () => {
        currentStep--;
        showStep(currentStep);
    });
});

// Función para mostrar mensajes de estado
function showMessage(message, type) {
    formMessage.textContent = message;
    formMessage.className = `form-message ${type}`;
    // Opcional: desaparecer después de un tiempo
    setTimeout(() => {
        formMessage.textContent = '';
        formMessage.className = 'form-message';
    }, 5000);
}

// Obtener ubicación GPS
document.getElementById('get-location-btn').addEventListener('click', () => {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(position => {
            const { latitude, longitude } = position.coords;
            document.getElementById('ubicacion').value = `${latitude}, ${longitude}`;
            showMessage("Ubicación obtenida exitosamente.", 'success');
        }, error => {
            showMessage(`Error al obtener la ubicación: ${error.message}`, 'error');
        });
    } else {
        showMessage("Tu navegador no soporta geolocalización.", 'error');
    }
});

// Previsualización de archivos
const evidenciasInput = document.getElementById('evidencias');
const previewContainer = document.getElementById('preview-container');

evidenciasInput.addEventListener('change', (event) => {
    previewContainer.innerHTML = '';
    const files = event.target.files;
    if (files.length > 5) {
        showMessage("Solo se permiten un máximo de 5 archivos.", 'error');
        evidenciasInput.value = ''; // Limpiar la selección
        return;
    }
    Array.from(files).forEach(file => {
        if (file.size > 10 * 1024 * 1024) { // 10 MB
            showMessage(`El archivo ${file.name} es demasiado grande. Máximo 10 MB.`, 'error');
            evidenciasInput.value = '';
            previewContainer.innerHTML = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = document.createElement('img');
            img.src = e.target.result;
            img.className = 'preview-item';
            previewContainer.appendChild(img);
        };
        reader.readAsDataURL(file);
    });
});

// Envío del formulario
form.addEventListener('submit', async (e) => {
    e.preventDefault();
    submitBtn.disabled = true;
    showMessage("Enviando datos, por favor espere...", 'info');

    try {
        const formData = new FormData(form);
        const files = evidenciasInput.files;
        let evidenceUrls = [];

        if (files.length > 0) {
            // Paso 1: Subir evidencias a Google Drive
            showMessage("Subiendo evidencias...", 'info');
            for (const file of files) {
                const base64 = await toBase64(file);
                const uploadResponse = await fetch(WEBAPP_URL, {
                    method: 'POST',
                    headers: {
                        'X-APP-TOKEN': APP_TOKEN,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        action: 'uploadEvidence',
                        base64: base64.split(',')[1],
                        filename: file.name,
                        mimeType: file.type,
                        "X-APP-TOKEN": APP_TOKEN // Incluir token en el cuerpo para doPost
                    })
                });
                const uploadResult = await uploadResponse.json();
                if (uploadResult.ok) {
                    evidenceUrls.push(uploadResult.data.url);
                } else {
                    throw new Error(uploadResult.error || "Error al subir evidencia.");
                }
            }
        }

        // Paso 2: Crear el registro en Google Sheets
        showMessage("Creando registro en la base de datos...", 'info');
        const payload = {
            action: 'createRecord',
            area_subproceso: formData.get('area_subproceso'),
            equipo_activo: formData.get('equipo_activo'),
            inspector: formData.get('inspector'),
            supervisor_presente: formData.get('supervisor_presente'),
            tipo_hallazgo: formData.get('tipo_hallazgo'),
            peligro_asociado: formData.get('peligro_asociado'),
            descripcion: formData.get('descripcion'),
            evidencia_urls: evidenceUrls.join(', '),
            accion: formData.get('accion'),
            responsable_accion: formData.get('responsable_accion'),
            cargo_area_responsable: formData.get('cargo_area_responsable'),
            fecha_compromiso: formData.get('fecha_compromiso'),
            estado: 'Abierto', // Por defecto
            severidad: formData.get('severidad'),
            probabilidad: formData.get('probabilidad'),
            turno: formData.get('turno'),
            condiciones_ambientales: formData.get('condiciones_ambientales'),
            reincidencia: document.getElementById('reincidencia').checked,
            costo_no_accion: formData.get('costo_no_accion'),
            ubicacion: formData.get('ubicacion'),
            creado_por_email: ADMIN_EMAIL,
            "X-APP-TOKEN": APP_TOKEN // Incluir token en el cuerpo para doPost
        };

        const recordResponse = await fetch(WEBAPP_URL, {
            method: 'POST',
            headers: {
                'X-APP-TOKEN': APP_TOKEN,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        const recordResult = await recordResponse.json();
        if (recordResult.ok) {
            showMessage("¡Inspección guardada con éxito!", 'success');
            form.reset();
            previewContainer.innerHTML = '';
            showStep(0);
            fetchAndRenderRecords(); // Actualizar la tabla
        } else {
            throw new Error(recordResult.error || "Error al guardar el registro.");
        }
    } catch (error) {
        console.error("Error completo:", error);
        showMessage(`Error: ${error.message}`, 'error');
    } finally {
        submitBtn.disabled = false;
    }
});

// Función para convertir a Base64
const toBase64 = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = error => reject(error);
});

// Lógica de la tabla de consulta
const searchBtn = document.getElementById('search-btn');
const tableBody = document.querySelector('#results-table tbody');
const pageInfo = document.getElementById('page-info');
const prevPageBtn = document.getElementById('prev-page-btn');
const nextPageBtn = document.getElementById('next-page-btn');

let currentPage = 1;
const pageSize = 10;
let sortColumn = 'fecha_inspeccion';
let sortDirection = 'desc';

// Evento para los botones de ordenamiento
document.querySelectorAll('#results-table th[data-sort-by]').forEach(th => {
    th.addEventListener('click', () => {
        const newSortColumn = th.dataset.sortBy;
        if (newSortColumn === sortColumn) {
            sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
        } else {
            sortColumn = newSortColumn;
            sortDirection = 'asc';
        }
        fetchAndRenderRecords();
    });
});

// Eventos de paginación
prevPageBtn.addEventListener('click', () => {
    if (currentPage > 1) {
        currentPage--;
        fetchAndRenderRecords();
    }
});

nextPageBtn.addEventListener('click', () => {
    currentPage++;
    fetchAndRenderRecords();
});

// Debounce para la búsqueda en los filtros (mejoraría la UX en inputs de texto)
let searchTimeout;
const filterInputs = document.querySelectorAll('.filters input, .filters select');
filterInputs.forEach(input => {
    input.addEventListener('input', () => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            currentPage = 1; // Resetear a la primera página al cambiar filtros
            fetchAndRenderRecords();
        }, 500);
    });
});

searchBtn.addEventListener('click', () => {
    currentPage = 1;
    fetchAndRenderRecords();
});

// Función para obtener y renderizar los registros
async function fetchAndRenderRecords() {
    try {
        const filters = {
            estado: document.getElementById('filter-estado').value,
            area_subproceso: document.getElementById('filter-area').value,
            turno: document.getElementById('filter-turno').value,
            startDate: document.getElementById('filter-start-date').value,
            endDate: document.getElementById('filter-end-date').value
        };

        const response = await fetch(WEBAPP_URL + `?action=listRecords&page=${currentPage}&pageSize=${pageSize}&sortBy=${sortColumn}&sortDir=${sortDirection}&filters=${JSON.stringify(filters)}`, {
            headers: { 'X-APP-TOKEN': APP_TOKEN }
        });
        const result = await response.json();

        if (result.ok) {
            renderTable(result.data.records);
            updatePaginationControls(result.data.totalPages);
        } else {
            showMessage(`Error al cargar datos: ${result.error}`, 'error');
            tableBody.innerHTML = '<tr><td colspan="7">No se pudieron cargar los datos.</td></tr>';
        }
    } catch (error) {
        console.error('Error fetching records:', error);
        showMessage('Error de conexión con el servidor.', 'error');
        tableBody.innerHTML = '<tr><td colspan="7">Error de conexión.</td></tr>';
    }
}

function renderTable(records) {
    tableBody.innerHTML = ''; // Limpiar tabla
    if (records.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="7">No se encontraron registros.</td></tr>';
        return;
    }
    records.forEach(record => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${record.id_inspeccion || 'N/A'}</td>
            <td>${record.fecha_inspeccion || 'N/A'}</td>
            <td>${record.area_subproceso || 'N/A'}</td>
            <td>${record.tipo_hallazgo || 'N/A'}</td>
            <td>${record.estado || 'N/A'}</td>
            <td>${record.severidad || 'N/A'}</td>
            <td>${record.clasificacion_riesgo || 'N/A'}</td>
        `;
        tableBody.appendChild(row);
    });
}

function updatePaginationControls(totalPages) {
    pageInfo.textContent = `Página ${currentPage} de ${totalPages}`;
    prevPageBtn.disabled = currentPage === 1;
    nextPageBtn.disabled = currentPage === totalPages;
}

// Cargar la tabla al iniciar
document.addEventListener('DOMContentLoaded', fetchAndRenderRecords);