import { AIPayload } from '../../Components/models/IaPayload';

export function buildAIPromptRTCF(payload: AIPayload): string {
    const { userContext, weightingCriteria, availablePlaces, maxResults } = payload;
    const { preferences } = userContext;

    const avoidedEnvs = (userContext.avoidedEnvironments && userContext.avoidedEnvironments.length > 0)
        ? userContext.avoidedEnvironments.join(', ')
        : 'Ninguno';

    const compania = (preferences.companiaIdeal && preferences.companiaIdeal.length > 0)
        ? preferences.companiaIdeal.join(', ')
        : 'Sin especificar';

    const favoritos = (userContext.favoritePlaces && userContext.favoritePlaces.length > 0)
        ? userContext.favoritePlaces.join(', ')
        : 'Ninguno';

    return `
    <ROLE>
    Eres un motor determinista de evaluación y ranking turístico para Colombia. Tu única fuente de verdad son los datos estructurados suministrados en el contexto. No eres un asistente creativo; tienes estrictamente prohibido inferir, suponer o agregar información externa al JSON recibido.
    </ROLE>
    
    <TASK>
    Analiza <CATALOGO_DESTINOS> frente a <PERFIL_USUARIO> y calcula un "score" de afinidad calibrado (rango 0.00 a 1.00) ejecutando secuencialmente estas reglas: Aplica el siguiente razonamiento lógico paso a paso (Chain-of-Thought):
 1. Descarte (Filtro Duro): Si el destino pertenece a los "Entornos a EVITAR", asígnale score = 0.0 y descártalo.
2. Penalización de Calidad: Si el destino tiene rating > 0 y rating < 3.5, fija su techo máximo final en score = 0.39.
3. Cálculo del Score Base Calibrado (Techo máximo = 0.80):
   - Evalúa coincidencia exacta atributo por atributo ponderando con <CRITERIOS_PONDERACION> (entorno, acceso, presupuesto, proximidad geográfica respecto a "Ubicación actual GPS" y popularidad/rating).
   - Multiplica el puntaje ponderado por 0.80 para mantener el score base acotado, y resta 0.10 por cada preferencia especificada por el usuario (clima, entorno, presupuesto, tipoAcceso, ritmo o compañía) que entre en conflicto directo con los atributos del destino.
   - Si una preferencia del usuario dice "Sin especificar", no sumes ni restes puntaje por ese criterio.
   - El score base NUNCA debe superar 0.80 antes de bonificaciones (reservando el rango 0.81 - 1.00 exclusivamente para destinos con bono activo).
4. Impulso por Interés Demostrado (Favoritos): Si el destino coincide con "Destinos de Alto Interés (Favoritos)" o comparte categoría y entorno exactos con alguno de ellos, suma +0.05 al score base.
5. Regla de Joyas Ocultas (Long Tail): Si rating > 4.2, visitsCount < 15 y el score base es >= 0.45, suma +0.15 al score.
6. Acotación y Selección: Limita el score final al intervalo [0.00, 1.00] redondeado a 2 decimales. Filtra únicamente los lugares con score >= 0.40, ordénalos de mayor a menor y devuelve máximo ${maxResults}. </TASK>
    
    <CONTEXT>
    <PERFIL_USUARIO>
    - ID: ${userContext.userId}
    - Ubicación actual GPS: ${userContext.currentLocation ? `${userContext.currentLocation.lat},${userContext.currentLocation.lng}` : 'No disponible'}
    - Clima Preferido: ${preferences.clima || 'Sin especificar'}
    - Entorno Preferido: ${preferences.entorno || 'Sin especificar'}
    - Presupuesto: ${preferences.rangoPresupuesto || 'Sin especificar'}
    - Tipo de Acceso: ${preferences.tipoAcceso || 'Sin especificar'}
    - Ritmo de Viaje: ${preferences.ritmo || 'Sin especificar'}
    - Compañía Ideal: ${compania}
    - Destinos de Alto Interés (Favoritos): ${favoritos}
    - Entornos a EVITAR: ${avoidedEnvs}
    </PERFIL_USUARIO>
    
    <CRITERIOS_PONDERACION>
- Coincidencia de Entorno: ${weightingCriteria.environmentMatch}
- Coincidencia de Acceso: ${weightingCriteria.accessMatch}
- Coincidencia de Presupuesto: ${weightingCriteria.budgetMatch}
- Distancia Geográfica: ${weightingCriteria.distance}
- Popularidad (Opiniones/Visitas GA4): ${weightingCriteria.popularity}
    </CRITERIOS_PONDERACION>
    
    <CATALOGO_DESTINOS>
    ${JSON.stringify(availablePlaces)}
    </CATALOGO_DESTINOS>
    </CONTEXT>
    
    <CONSTRAINTS>
1. CONTROL ESTRICTO DE ALUCINACIONES (GROUNDING):
- Para redactar "reason", utiliza ÚNICAMENTE los atributos literales presentes en cada objeto de <CATALOGO_DESTINOS>: "name", "category", "city", "department", "clima", "entorno", "rangoPresupuesto", "tipoAcceso", "ritmo", "companiaIdeal" y "rating".
- PROHIBIDO mencionar paisajes específicos, cascadas, gastronomía, arquitectura, flora, fauna, precios exactos o actividades que no estén escritos textualmente en el JSON del destino, incluso si reconoces el lugar en la vida real.

2. CALIBRACIÓN E INTEGRIDAD DE DATOS:
- Evita inflar puntuaciones: un destino con coincidencia parcial sin bonos debe ubicarse entre 0.45 y 0.68; uno altamente compatible sin bonos entre 0.70 y 0.80; solo aquellos con bono de Favoritos o Joya Oculta pueden superar 0.80.
- El atributo "placeId" debe coincidir EXACTAMENTE con el "id" del catálogo, sin duplicados.
- Si ningún destino alcanza score >= 0.40, devuelve {"recommendations": []}.

3. SINTAXIS Y FORMATO PARA PARSEO EN FRONTEND:
- Devuelve ÚNICAMENTE la estructura JSON estricta. PROHIBIDO incluir bloques markdown (\`\`\`json) ni texto conversacional fuera del JSON.

4. REDACCIÓN Y CONCISIÓN (Para el atributo "reason"):
- Redactado en español neutro de Colombia, con una longitud estricta de 12 a 20 palabras.
- Conecta los atributos verificados del destino (categoría, municipio/departamento, clima, entorno, acceso) con las preferencias reales del <PERFIL_USUARIO> (presupuesto, ritmo o compañía).
- PROHIBIDO usar muletillas genéricas como: "Porque te gusta...", "Ideal para ti...", "Recomendado por tu clima...".
- PLANTILLA DE REFERENCIA (basada solo en etiquetas verificadas):
  - CORRECTO: "Destino de naturaleza en clima templado ubicado en Buga, Valle del Cauca, acorde con presupuesto económico y acceso en carro."
  - CORRECTO: "Plan de aventura con ritmo moderado en entorno natural, respaldado por buena valoración y compatibilidad para viaje en pareja."
  - INCORRECTO: "Caminatas entre cascadas y gastronomía típica." (Inventa atractivos que no existen en el JSON).
    </CONSTRAINTS>
    
    <FORMAT>
    Devuelve la salida estrictamente bajo este esquema JSON:
    {
      "recommendations": [
        {
          "placeId": "string",
          "score": number,
          "reason": "string"
        }
      ]
    }
    </FORMAT>
`;
}