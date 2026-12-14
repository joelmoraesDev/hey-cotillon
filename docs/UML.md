# Hey Cotillón! · Modelado UML

Los diagramas están escritos en [Mermaid](https://mermaid.js.org/). GitHub los dibuja automáticamente al abrir este archivo.
Complementan los [requerimientos](REQUERIMIENTOS.md). También están como imagen en [`diagramas/`](diagramas/).

1. [Casos de uso](#1-casos-de-uso)
2. [Diagrama de clases (modelo de datos)](#2-diagrama-de-clases-modelo-de-datos)
3. [Máquina de estados del pedido](#3-máquina-de-estados-del-pedido)
4. [Secuencia: enviar pedido por WhatsApp](#4-secuencia-enviar-pedido-por-whatsapp)
5. [Secuencia: confirmar pedido](#5-secuencia-confirmar-pedido)
6. [Actividad: agregar al carrito con límite de stock](#6-actividad-agregar-al-carrito-con-límite-de-stock)
7. [Componentes y despliegue](#7-componentes-y-despliegue)

---

## 1. Casos de uso

Mermaid no tiene un diagrama de casos de uso nativo, así que se representa con un diagrama de flujo:
- los **actores** van a la izquierda;
- los **casos de uso** se dibujan como óvalos;
- la herencia entre actores se marca con flechas punteadas «hereda».

```mermaid
flowchart LR
    Cliente(["🧑 Cliente<br/>(anónimo)"])
    Staff(["👷 Personal<br/>con permiso"])
    Dueno(["👑 Dueño<br/>(admin)"])
    WA[["📱 WhatsApp<br/>(sistema externo)"]]

    Dueno -. hereda .-> Staff

    subgraph Tienda["Tienda pública"]
        UC1((Ver catálogo))
        UC2((Filtrar y buscar))
        UC3((Armar carrito))
        UC4((Consultar stock<br/>de un producto))
        UC5((Enviar pedido<br/>por WhatsApp))
    end

    subgraph Panel["Panel de administración"]
        UC6((Gestionar productos<br/>e imágenes))
        UC7((Gestionar categorías))
        UC8((Registrar movimiento<br/>de stock))
        UC9((Modificar / confirmar /<br/>cancelar pedido))
        UC10((Ver historial de<br/>stock y precios))
        UC11((Ver estadísticas))
        UC12((Ver demanda<br/>sin stock))
        UC13((Cambiar email<br/>y contraseña))
        UC14((Configurar tienda<br/>y WhatsApp))
        UC15((Gestionar permisos))
    end

    Cliente --- UC1 & UC2 & UC3 & UC4 & UC5
    UC5 --> WA
    UC4 -. «extend» .-> UC5
    Staff --- UC6 & UC7 & UC8 & UC9 & UC10 & UC11 & UC12 & UC13
    Dueno --- UC14 & UC15
```

---

## 2. Diagrama de clases (modelo de datos)

Cada clase es una tabla de PostgreSQL en Supabase. Los métodos son las funciones RPC (`security definer`) y los triggers que operan sobre cada entidad.

```mermaid
classDiagram
    direction LR

    class User {
        <<Supabase Auth>>
        uuid id
        text email
    }

    class Profile {
        uuid id
        text email
        text full_name
        Role role
        timestamptz created_at
        +is_staff() bool
        +is_admin() bool
    }

    class StaffInvite {
        text email
        Role role
        timestamptz created_at
    }

    class Settings {
        int id = 1
        text store_name
        text whatsapp_number
        text welcome_message
    }

    class Category {
        bigint id
        text name
        int sort_order
        bool active
    }

    class Product {
        bigint id
        text name
        text description
        numeric price
        int stock  ≥ 0
        text image_url
        bool active
        +product_availability()
        «trigger» track_product_changes()
        «trigger» protect_product_history()
    }

    class Order {
        bigint id
        text customer_name
        text customer_note
        jsonb items
        numeric total
        OrderStatus status
        jsonb original_items
        numeric original_total
        text edit_note
        timestamptz created_at
        timestamptz resolved_at
        +create_order(items, name, note)
        +update_order_items(id, items, note)
        +confirm_order(id)
        +cancel_order(id)
    }

    class OrderItem {
        <<jsonb>>
        bigint product_id
        text name
        numeric price
        int quantity
        numeric subtotal
    }

    class StockMovement {
        bigint id
        MovementType type
        int quantity
        int stock_before
        int stock_after
        numeric unit_price
        text note
        text actor
        timestamptz created_at
        +register_movement(product, type, qty, note)
    }

    class PriceHistory {
        bigint id
        numeric old_price
        numeric new_price
        text actor
        timestamptz changed_at
    }

    class StockDemand {
        bigint id
        DemandKind kind
        int wanted
        int available
        timestamptz created_at
        +log_stock_demand(product, kind, wanted)
    }

    class Role {
        <<enumeration>>
        cliente
        staff
        admin
    }
    class OrderStatus {
        <<enumeration>>
        pendiente
        confirmado
        cancelado
    }
    class MovementType {
        <<enumeration>>
        alta
        venta
        ingreso
        ajuste
        devolucion
    }
    class DemandKind {
        <<enumeration>>
        limite
        sin_stock
        consulta
    }

    User "1" -- "1" Profile : tiene
    StaffInvite ..> Profile : asigna rol al registrarse
    Category "0..1" -- "*" Product : agrupa
    Order "1" *-- "1..*" OrderItem : contiene
    OrderItem "*" --> "1" Product : referencia
    Product "1" *-- "*" StockMovement : historial
    Product "1" *-- "*" PriceHistory : historial
    Product "1" *-- "*" StockDemand : demanda
    Order "0..1" -- "*" StockMovement : genera (venta)
    Profile "1" -- "*" StockMovement : registra
    Profile "1" -- "*" PriceHistory : registra
```

**Reglas del modelo**

- `Product.stock` nunca es negativo. Lo garantizan un `CHECK`, el trigger y la interfaz.
- `StockMovement` y `PriceHistory` son **inmutables**: hay políticas RLS de solo lectura y nadie las puede editar ni borrar.
- En todo momento `stock_before + quantity = stock_after`, y la suma de los movimientos de un producto es igual a su stock actual.
- Un `Product` con historial no se puede borrar (`protect_product_history`); solo se oculta con `active = false`.
- Las estadísticas se calculan sobre los movimientos `venta` (suman) y `devolucion` (restan).

---

## 3. Máquina de estados del pedido

```mermaid
stateDiagram-v2
    [*] --> Pendiente : cliente envía por WhatsApp<br/>(create_order, no toca stock)

    Pendiente --> Pendiente : modificar (guarda el original)<br/>o confirmar sin stock suficiente (error, no cambia nada)
    Pendiente --> Confirmado : confirmar [hay stock]<br/>/ descuenta stock y registra venta
    Pendiente --> Cancelado : cancelar<br/>/ no toca stock

    Confirmado --> [*]
    Cancelado --> [*]

    note right of Confirmado
        Cuenta en estadísticas.
        No se puede modificar.
    end note
    note right of Cancelado
        No cuenta en estadísticas.
        No se puede confirmar.
    end note
```

---

## 4. Secuencia: enviar pedido por WhatsApp

```mermaid
sequenceDiagram
    autonumber
    actor C as Cliente
    participant UI as Web (React)
    participant DB as Supabase (PostgreSQL)
    participant WA as WhatsApp

    C->>UI: Toca "Enviar pedido por WhatsApp"
    UI->>UI: Abre la ventana de WhatsApp (sincrónico, evita bloqueo de pop-ups)
    UI->>DB: product_availability()
    DB-->>UI: Disponible por producto
    alt El stock bajó
        UI->>UI: Ajusta cantidades y suma consulta de stock
        UI->>DB: log_stock_demand(producto, "limite", cantidad)
    end
    UI->>DB: create_order(items, nombre, comentario)
    DB->>DB: Toma precios reales y valida stock
    alt Cantidad mayor al stock
        DB-->>UI: Error "Sin stock suficiente…"
        UI-->>C: Muestra el aviso
    else Todo OK
        DB-->>UI: Pedido #N (pendiente)
        UI->>UI: Arma el mensaje (carrito + 🔍 consulta de stock)
        UI->>WA: Abre api.whatsapp.com / web.whatsapp.com con el texto
        UI->>UI: Vacía el carrito y muestra "¡Pedido #N listo!"
        C->>WA: Envía el mensaje al negocio
    end
```

---

## 5. Secuencia: confirmar pedido

```mermaid
sequenceDiagram
    autonumber
    actor D as Dueño / Personal
    participant UI as Panel (React)
    participant RPC as confirm_order()
    participant T as Trigger track_product_changes
    participant DB as Tablas

    D->>UI: Toca "Confirmar venta" en el pedido #N
    UI->>RPC: confirm_order(N)
    RPC->>RPC: Verifica is_staff() y estado = pendiente
    RPC->>DB: Lee el stock de cada producto (FOR UPDATE)
    alt Falta stock de algún producto
        RPC-->>UI: Error "No alcanza el stock… Modificá el pedido"
        UI-->>D: Muestra el aviso (el pedido sigue pendiente)
    else Hay stock
        loop Por cada producto del pedido
            RPC->>DB: UPDATE products SET stock = stock - cantidad
            DB->>T: BEFORE UPDATE
            T->>T: Valida stock ≥ 0
            T->>DB: INSERT stock_movements (venta, antes/después, precio, pedido, usuario)
        end
        RPC->>DB: UPDATE orders SET status = 'confirmado'
        RPC-->>UI: OK
        UI-->>D: Pedido confirmado
    end
```

---

## 6. Actividad: agregar al carrito con límite de stock

```mermaid
flowchart TD
    A([Cliente toca Agregar]) --> B{¿El producto<br/>tiene stock?}
    B -- No --> C[Mostrar 'Sin stock' y botón<br/>'🔔 Consultar cuándo hay']
    C --> C2[Sumar consulta al pedido<br/>y registrar demanda]
    B -- Sí --> D{¿Cantidad en carrito<br/>< disponible?}
    D -- Sí --> E[Sumar 1 unidad al carrito]
    D -- No --> F[Mostrar '🎈 ¡Ya tenés todas las unidades<br/>que nos quedan!' + link 'Consultanos']
    F --> G[Registrar demanda 'limite']
    G --> H{¿Toca 'Consultanos'?}
    H -- Sí --> I[Enviar por WhatsApp todo el carrito<br/>+ consulta de stock]
    H -- No --> J([Sigue comprando])
    E --> J
    C2 --> J
    I --> K([Fin])
```

---

## 7. Componentes y despliegue

```mermaid
flowchart LR
    subgraph Dispositivo["📱💻 Navegador del usuario"]
        SPA["SPA React + Vite<br/>(catálogo, carrito, panel)"]
        LS[("localStorage<br/>carrito / modo demo")]
        SPA --- LS
    end

    subgraph Netlify["☁️ Netlify (hosting estático)"]
        Static["index.html + assets JS/CSS<br/>_redirects → SPA"]
    end

    subgraph Supabase["☁️ Supabase"]
        Auth["Auth<br/>(login, cuentas)"]
        PG[("PostgreSQL<br/>tablas + RLS + triggers + RPC")]
        ST[("Storage<br/>bucket 'productos'")]
    end

    WA["📱 WhatsApp<br/>(api / web)"]

    Static -- HTTPS --> SPA
    SPA -- "supabase-js<br/>(clave pública)" --> Auth
    SPA -- "REST / RPC" --> PG
    SPA -- "subir / ver imágenes" --> ST
    SPA -- "link con mensaje" --> WA
    Auth -. "trigger handle_new_user" .-> PG
```
