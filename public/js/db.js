/* ==========================================
   PAPELERÍA ULEAM
   GESTIÓN DE BASE DE DATOS FIRESTORE
========================================== */

// ==========================================
// 1. ESTADOS Y TRANSICIONES DE PEDIDOS
// ==========================================

const ETIQUETAS_ESTADO = {
    pendiente: "Pendiente",
    confirmado: "Confirmado",
    en_preparacion: "En preparación",
    en_camino: "En camino",
    listo_para_retirar: "Listo para retirar",
    entregado: "Entregado",
    cancelado: "Cancelado"
};

const TRANSICIONES_VALIDAS = {
    pendiente: ["confirmado", "cancelado"],
    confirmado: ["en_preparacion", "cancelado"],
    en_preparacion: [
        "en_camino",
        "listo_para_retirar",
        "cancelado"
    ],
    en_camino: ["entregado", "cancelado"],
    listo_para_retirar: ["entregado", "cancelado"],
    entregado: [],
    cancelado: []
};

// ==========================================
// 2. USUARIOS
// ==========================================

async function obtenerUsuario(uid) {

    const documento = await db.collection("usuarios")
        .doc(uid)
        .get();

    if (!documento.exists) return null;

    return {
        id: documento.id,
        ...documento.data()
    };
}

async function crearUsuarioDB(uid, datos) {

    const usuario = {
        nombre: datos.nombre || "",
        apellido: datos.apellido || "",
        correo: datos.correo || "",
        rol: "cliente",
        fechaRegistro:
            firebase.firestore.FieldValue.serverTimestamp()
    };

    await db.collection("usuarios")
        .doc(uid)
        .set(usuario);

    return usuario;
}

// ==========================================
// 3. PRODUCTOS
// ==========================================

async function listarProductos() {

    const resultado = await db.collection("productos").get();

    return resultado.docs.map(documento => ({
        id: documento.id,
        ...documento.data()
    }));
}

async function obtenerProducto(productoId) {

    const documento = await db.collection("productos")
        .doc(productoId)
        .get();

    if (!documento.exists) return null;

    return {
        id: documento.id,
        ...documento.data()
    };
}

async function crearProducto(datos) {

    const producto = {
        nombre: datos.nombre,
        descripcion: datos.descripcion || "",
        categoria: datos.categoria || "",
        precio: Number(datos.precio),
        unidad: datos.unidad || "unidad",
        stock_actual: Number(
            datos.stock_actual ?? datos.stock ?? 0
        ),
        imagen_url: datos.imagen_url || datos.imagen || "",
        activo: true,
        created_at:
            firebase.firestore.FieldValue.serverTimestamp()
    };

    if (
        !producto.nombre ||
        !Number.isFinite(producto.precio) ||
        producto.precio < 0 ||
        !Number.isInteger(producto.stock_actual) ||
        producto.stock_actual < 0
    ) {
        throw new Error("Los datos del producto no son válidos.");
    }

    const referencia = await db.collection("productos")
        .add(producto);

    return referencia.id;
}

async function actualizarProducto(productoId, datos) {

    const cambios = { ...datos };

    if (datos.precio !== undefined) {
        cambios.precio = Number(datos.precio);
    }

    if (datos.stock_actual !== undefined) {
        cambios.stock_actual = Number(datos.stock_actual);
    }

    await db.collection("productos")
        .doc(productoId)
        .update(cambios);
}

async function eliminarProducto(productoId) {

    await db.collection("productos")
        .doc(productoId)
        .delete();
}

// ==========================================
// 4. CATEGORÍAS
// ==========================================

async function listarCategorias() {

    const resultado = await db.collection("categorias").get();

    return resultado.docs.map(documento => ({
        id: documento.id,
        ...documento.data()
    }));
}

// ==========================================
// 5. CREAR PEDIDO
// El pedido inicia pendiente.
// NO descuenta existencias todavía.
// ==========================================

async function crearPedido(datosPedido) {

    const usuario = auth.currentUser;

    if (!usuario) {
        throw new Error("Debes iniciar sesión para realizar un pedido.");
    }

    const productosPedido = datosPedido.productos || [];

    if (!productosPedido.length) {
        throw new Error("El pedido no contiene productos.");
    }

    const detalles = productosPedido.map(item => {

        const productoId = item.productoId || item.id;
        const cantidad = Number(item.cantidad);

        if (!productoId || !Number.isInteger(cantidad) || cantidad <= 0) {
            throw new Error("Hay productos o cantidades no válidas.");
        }

        return {
            productoId,
            cantidad
        };
    });

    const formaPago = datosPedido.forma_pago || "efectivo";
    const datosTransferencia = datosPedido.datos_transferencia || null;

    // Validar los datos de transferencia.
    if (formaPago === "transferencia") {

        if (!datosTransferencia) {
            throw new Error("Debes completar los datos de la transferencia.");
        }

        const titular = String(datosTransferencia.titular_origen || "").trim();
        const referenciaTransferencia = String(datosTransferencia.referencia || "").trim();
        const fechaTransferencia = String(datosTransferencia.fecha || "").trim();

        if (!titular || !referenciaTransferencia || !fechaTransferencia) {
            throw new Error("Los datos de la transferencia están incompletos.");
        }

        datosTransferencia.titular_origen = titular;
        datosTransferencia.referencia = referenciaTransferencia;
        datosTransferencia.fecha = fechaTransferencia;

    } else if (formaPago !== "efectivo") {
        throw new Error("La forma de pago seleccionada no es válida.");
    }

    let datosUsuario;

    try {
        console.log("PRUEBA 1: consultando usuario...", usuario.uid);
        datosUsuario = await obtenerUsuario(usuario.uid);
        console.log("PRUEBA 1 CORRECTA:", datosUsuario);
    } catch (error) {
        console.error("FALLO EN PRUEBA 1: consulta del usuario", error);
        throw new Error("FALLO AL CONSULTAR EL USUARIO: " + error.message);
    }

    if (!datosUsuario) {
        throw new Error("No se encontró tu información de usuario.");
    }

    const referencia = db.collection("pedidos").doc();

    const pedido = {
        cliente_id: usuario.uid,

        cliente_nombre: [
            datosUsuario.nombre || "",
            datosUsuario.apellido || ""
        ].filter(Boolean).join(" "),

        productos: detalles,
        total: 0,

        tipo_entrega: datosPedido.tipo_entrega || "delivery",
        direccion_entrega: datosPedido.direccion_entrega || "",
        zona_id: datosPedido.zona_id || "",

        forma_pago: formaPago,
        comprobante_url: datosPedido.comprobante_url || null,

        estado: "pendiente",
        stock_descontado: false,

        created_at:
            firebase.firestore.FieldValue.serverTimestamp(),

        historial: [{
            estado: "pendiente",
            nota: "Pedido realizado por el cliente",
            fecha: firebase.firestore.Timestamp.now()
        }]
    };

    // Guardar pedido y transferencia en una sola operación.
    // Los datos de transferencia quedan separados del pedido.

    try {

        console.log("PRUEBA 2: guardando pedido...", pedido);

        const lote = db.batch();

        lote.set(referencia, pedido);

        if (formaPago === "transferencia") {

            const referenciaTransferencia = db.collection("transferencias")
                .doc(referencia.id);

            const transferenciaPrivada = {
                pedido_id: referencia.id,
                cliente_id: usuario.uid,

                titular_origen: datosTransferencia.titular_origen,
                referencia: datosTransferencia.referencia,
                fecha: datosTransferencia.fecha,

                estado_verificacion: "pendiente",

                created_at:
                    firebase.firestore.FieldValue.serverTimestamp()
            };

            lote.set(referenciaTransferencia, transferenciaPrivada);
        }

        await lote.commit();

        console.log("PRUEBA 2 CORRECTA. ID:", referencia.id);

    } catch (error) {
        console.error("FALLO EN PRUEBA 2: guardar pedido y transferencia", error);
        throw new Error("FALLO AL GUARDAR EL PEDIDO: " + error.message);
    }

    return referencia.id;
}

// ==========================================
// 6. CONSULTAR PEDIDOS
// ==========================================

async function listarPedidosCliente(clienteId) {

    const resultado = await db.collection("pedidos")
        .where("cliente_id", "==", clienteId)
        .get();

    const pedidos = resultado.docs.map(documento => ({
        id: documento.id,
        ...documento.data()
    }));

    pedidos.sort((a, b) => {
        const fechaA = a.created_at?.toMillis?.() || 0;
        const fechaB = b.created_at?.toMillis?.() || 0;
        return fechaB - fechaA;
    });

    return pedidos;
}

// Compatibilidad con el nombre anterior.
async function listarPedidosUsuario(usuarioId) {
    return listarPedidosCliente(usuarioId);
}

async function listarPedidos() {

    const resultado = await db.collection("pedidos")
        .get();

    return resultado.docs.map(documento => ({
        id: documento.id,
        ...documento.data()
    }));
}

// ==========================================
// 7. CAMBIAR ESTADO DEL PEDIDO
// PATRÓN STATE
// ==========================================

async function cambiarEstado(
    pedidoId,
    pedido,
    nuevoEstado,
    nota = ""
) {

    const usuario = auth.currentUser;

    if (!usuario) {
        throw new Error("Debes iniciar sesión.");
    }

    const transiciones = TRANSICIONES_VALIDAS[pedido.estado] || [];

    if (!transiciones.includes(nuevoEstado)) {
        throw new Error(
            `No se permite cambiar de ${ETIQUETAS_ESTADO[pedido.estado] || pedido.estado} a ${ETIQUETAS_ESTADO[nuevoEstado] || nuevoEstado}.`
        );
    }

    const referenciaPedido = db.collection("pedidos")
        .doc(pedidoId);

    await db.runTransaction(async transaccion => {

        const documentoPedido = await transaccion.get(referenciaPedido);

        if (!documentoPedido.exists) {
            throw new Error("El pedido ya no existe.");
        }

        const datosActuales = documentoPedido.data();

        if (datosActuales.estado !== pedido.estado) {
            throw new Error(
                "El pedido fue modificado. Actualiza la página e inténtalo nuevamente."
            );
        }

        const actualizaciones = {
            estado: nuevoEstado,
            actualizadoPor: usuario.uid,
            fechaActualizacion:
                firebase.firestore.FieldValue.serverTimestamp(),
            historial: firebase.firestore.FieldValue.arrayUnion({
                estado: nuevoEstado,
                nota: nota,
                usuarioId: usuario.uid,
                fecha: firebase.firestore.Timestamp.now()
            })
        };

        // ----------------------------------
        // CONFIRMAR PEDIDO: DESCONTAR STOCK
        // ----------------------------------

        if (
            nuevoEstado === "confirmado" &&
            !datosActuales.stock_descontado
        ) {

            const productosPedido = datosActuales.productos || [];

            if (!productosPedido.length) {
                throw new Error("El pedido no contiene productos.");
            }

            const referenciasProductos = productosPedido.map(item =>
                db.collection("productos").doc(item.productoId)
            );

            const documentosProductos = [];

            // Leer todos los productos antes de realizar escrituras.
            for (const referencia of referenciasProductos) {
                documentosProductos.push(
                    await transaccion.get(referencia)
                );
            }

            let total = 0;
            const detalles = [];

            documentosProductos.forEach((documento, indice) => {

                if (!documento.exists) {
                    throw new Error("Uno de los productos ya no existe.");
                }

                const producto = documento.data();
                const item = productosPedido[indice];
                const cantidad = Number(item.cantidad);
                const stock = Number(producto.stock_actual ?? 0);

                if (producto.activo === false) {
                    throw new Error(
                        `El producto ${producto.nombre} está desactivado.`
                    );
                }

                if (!Number.isInteger(cantidad) || cantidad <= 0) {
                    throw new Error("Cantidad de producto no válida.");
                }

                if (stock < cantidad) {
                    throw new Error(
                        `Stock insuficiente para ${producto.nombre}. Disponible: ${stock}.`
                    );
                }

                const precio = Number(producto.precio);

                if (!Number.isFinite(precio) || precio < 0) {
                    throw new Error(
                        `El precio de ${producto.nombre} no es válido.`
                    );
                }

                const subtotal = precio * cantidad;

                total += subtotal;

                detalles.push({
                    productoId: documento.id,
                    nombre: producto.nombre,
                    precio: precio,
                    cantidad: cantidad,
                    subtotal: subtotal
                });
            });

            // Descontar existencias.
            documentosProductos.forEach((documento, indice) => {

                const cantidad = Number(
                    productosPedido[indice].cantidad
                );

                transaccion.update(documento.ref, {
                    stock_actual:
                        Number(documento.data().stock_actual ?? 0) - cantidad
                });
            });

            actualizaciones.productos = detalles;
            actualizaciones.total = total;
            actualizaciones.stock_descontado = true;
            actualizaciones.fechaConfirmacion =
                firebase.firestore.FieldValue.serverTimestamp();
        }

        // ----------------------------------
        // CANCELAR: DEVOLVER STOCK
        // Solo si ya se había descontado.
        // ----------------------------------

        if (
            nuevoEstado === "cancelado" &&
            datosActuales.stock_descontado === true
        ) {

            const productosPedido = datosActuales.productos || [];

            const referenciasProductos = productosPedido.map(item =>
                db.collection("productos").doc(item.productoId)
            );

            const documentosProductos = [];

            for (const referencia of referenciasProductos) {
                documentosProductos.push(
                    await transaccion.get(referencia)
                );
            }

            documentosProductos.forEach((documento, indice) => {

                if (!documento.exists) {
                    throw new Error(
                        "No se puede devolver el stock: falta un producto."
                    );
                }

                const cantidad = Number(
                    productosPedido[indice].cantidad
                );

                const stockActual = Number(
                    documento.data().stock_actual ?? 0
                );

                transaccion.update(documento.ref, {
                    stock_actual: stockActual + cantidad
                });
            });

            actualizaciones.stock_descontado = false;
            actualizaciones.fechaCancelacion =
                firebase.firestore.FieldValue.serverTimestamp();
        }

        transaccion.update(referenciaPedido, actualizaciones);
    });

    return true;
}

// ==========================================
// 8. COMPATIBILIDAD CON FUNCIÓN ANTERIOR
// ==========================================

async function cambiarEstadoPedido(
    pedidoId,
    pedido,
    nuevoEstado,
    usuarioId,
    nota = ""
) {
    return cambiarEstado(
        pedidoId,
        pedido,
        nuevoEstado,
        nota
    );
}


// ==========================================
// 9. GESTIÓN DE REPARTIDORES
// ==========================================

// Obtener todos los usuarios con rol repartidor.
async function listarRepartidores() {

    const resultado = await db.collection("usuarios")
        .where("rol", "==", "repartidor")
        .get();

    return resultado.docs.map(documento => {

        const datos = documento.data();

        return {
            id: documento.id,
            nombre: [
                datos.nombre || "",
                datos.apellido || ""
            ].filter(Boolean).join(" "),
            correo: datos.correo || ""
        };

    });

}

// Asignar un pedido a un repartidor.
async function asignarRepartidor(pedidoId, repartidorId) {

    if (!auth.currentUser) {
        throw new Error("Debes iniciar sesión.");
    }

    if (!pedidoId || !repartidorId) {
        throw new Error("Faltan datos para realizar la asignación.");
    }

    const referenciaPedido = db.collection("pedidos").doc(pedidoId);
    const referenciaRepartidor = db.collection("usuarios").doc(repartidorId);

    await db.runTransaction(async transaccion => {

        const documentoPedido = await transaccion.get(referenciaPedido);
        const documentoRepartidor = await transaccion.get(referenciaRepartidor);

        if (!documentoPedido.exists) {
            throw new Error("El pedido no existe.");
        }

        if (!documentoRepartidor.exists) {
            throw new Error("El repartidor no existe.");
        }

        const pedido = documentoPedido.data();
        const repartidor = documentoRepartidor.data();

        if (repartidor.rol !== "repartidor") {
            throw new Error("El usuario seleccionado no tiene rol de repartidor.");
        }

        if (pedido.tipo_entrega !== "delivery") {
            throw new Error("Solo se pueden asignar pedidos de delivery.");
        }

        if (!["confirmado", "en_preparacion"].includes(pedido.estado)) {
            throw new Error("El pedido debe estar confirmado o en preparación.");
        }

        transaccion.update(referenciaPedido, {
            repartidor_id: repartidorId,
            repartidor_nombre: [
                repartidor.nombre || "",
                repartidor.apellido || ""
            ].filter(Boolean).join(" "),
            asignado_por: auth.currentUser.uid,
            fecha_asignacion: firebase.firestore.FieldValue.serverTimestamp()
        });

    });

    return true;
}


 
// ==========================================
// 10. GESTIÓN DE ENTREGAS DEL REPARTIDOR
// ==========================================

// Obtener pedidos asignados al repartidor que inició sesión.
async function listarEntregasRepartidor() {

    const usuario = auth.currentUser;

    if (!usuario) {
        throw new Error("Debes iniciar sesión.");
    }

    const datosUsuario = await obtenerUsuario(usuario.uid);

    if (!datosUsuario || datosUsuario.rol !== "repartidor") {
        throw new Error("No tienes permisos de repartidor.");
    }

    const resultado = await db.collection("pedidos")
        .where("repartidor_id", "==", usuario.uid)
        .where("tipo_entrega", "==", "delivery")
        .get();

    const pedidos = resultado.docs.map(documento => ({
        id: documento.id,
        ...documento.data()
    }));

    pedidos.sort((a, b) => {
        const fechaA = a.created_at?.toMillis?.() || 0;
        const fechaB = b.created_at?.toMillis?.() || 0;
        return fechaB - fechaA;
    });

    return pedidos;
}


// Iniciar una entrega y registrar el tiempo estimado.
async function iniciarEntregaRepartidor(pedidoId, minutos) {

    const usuario = auth.currentUser;

    if (!usuario) {
        throw new Error("Debes iniciar sesión.");
    }

    const tiemposPermitidos = [5, 10, 15, 20, 30, 45, 60];

    minutos = Number(minutos);

    if (!tiemposPermitidos.includes(minutos)) {
        throw new Error("El tiempo estimado seleccionado no es válido.");
    }

    const referenciaPedido = db.collection("pedidos").doc(pedidoId);

    await db.runTransaction(async transaccion => {

        const documento = await transaccion.get(referenciaPedido);

        if (!documento.exists) {
            throw new Error("El pedido no existe.");
        }

        const pedido = documento.data();

        if (pedido.repartidor_id !== usuario.uid) {
            throw new Error("Este pedido no está asignado a tu cuenta.");
        }

        if (pedido.tipo_entrega !== "delivery") {
            throw new Error("Este pedido no es de delivery.");
        }

        if (pedido.estado !== "en_preparacion") {
            throw new Error("El pedido debe estar en preparación para iniciar la entrega.");
        }

        transaccion.update(referenciaPedido, {

            estado: "en_camino",

            tiempo_estimado_minutos: minutos,

            fecha_salida:
                firebase.firestore.FieldValue.serverTimestamp(),

            actualizadoPor: usuario.uid,

            fechaActualizacion:
                firebase.firestore.FieldValue.serverTimestamp(),

            historial:
                firebase.firestore.FieldValue.arrayUnion({
                    estado: "en_camino",
                    nota: "El repartidor inició la entrega. Tiempo estimado: " + minutos + " minutos.",
                    usuarioId: usuario.uid,
                    fecha: firebase.firestore.Timestamp.now()
                })

        });

    });

    return true;
}


// Marcar un pedido como entregado.
async function marcarPedidoEntregadoRepartidor(pedidoId) {

    const usuario = auth.currentUser;

    if (!usuario) {
        throw new Error("Debes iniciar sesión.");
    }

    const referenciaPedido = db.collection("pedidos").doc(pedidoId);

    await db.runTransaction(async transaccion => {

        const documento = await transaccion.get(referenciaPedido);

        if (!documento.exists) {
            throw new Error("El pedido no existe.");
        }

        const pedido = documento.data();

        if (pedido.repartidor_id !== usuario.uid) {
            throw new Error("Este pedido no está asignado a tu cuenta.");
        }

        if (pedido.estado !== "en_camino") {
            throw new Error("El pedido debe estar en camino para marcarlo como entregado.");
        }

        transaccion.update(referenciaPedido, {

            estado: "entregado",

            fecha_entrega:
                firebase.firestore.FieldValue.serverTimestamp(),

            actualizadoPor: usuario.uid,

            fechaActualizacion:
                firebase.firestore.FieldValue.serverTimestamp(),

            historial:
                firebase.firestore.FieldValue.arrayUnion({
                    estado: "entregado",
                    nota: "Pedido entregado al cliente.",
                    usuarioId: usuario.uid,
                    fecha: firebase.firestore.Timestamp.now()
                })

        });

    });

    return true;
}
