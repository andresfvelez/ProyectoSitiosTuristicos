import * as React from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase/firebaseConfig';
import { mostrarAlerta } from '../Layouts/Utils/alertUtils';

interface AuthContextType {
    usuario: User | null;
    rol: string | null;
    cargando: boolean;
}

const CLAVE_EXP = 'sesionExp';
const CLAVE_ACTIVIDAD = 'ultimaActividad';
const INACTIVIDAD_MS = 5 * 60 * 1000; // requisito tuyo

const cerrarSesion = async () => {
    localStorage.removeItem(CLAVE_EXP);
    localStorage.removeItem(CLAVE_ACTIVIDAD);
    await auth.signOut();
};


const AuthContext = React.createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
    const [usuario, setUsuario] = React.useState<User | null>(null);
    const [rol, setRol] = React.useState<string | null>(null);
    const [cargando, setCargando] = React.useState<boolean>(true);

    React.useEffect(() => {
        //  Escuchador global de autenticación
        const desuscribir = onAuthStateChanged(auth, async (userFirebase) => {
            if (userFirebase) {
                const esValido = await validarVigenciaToken(userFirebase);

                if (esValido) {
                    setUsuario(userFirebase);
                    const docRef = doc(db, "usuarios", userFirebase.uid);
                    const docSnap = await getDoc(docRef);
                    if (docSnap.exists()) {
                        setRol(docSnap.data().rol);
                    }
                } else {
                    setUsuario(null);
                    setRol(null);
                    mostrarAlerta({
                        title: 'Sesión Expirada',
                        text: 'Tu tiempo de sesión ha caducado por seguridad. Por favor ingresa nuevamente.',
                        icon: 'warning'
                    }).then(() => {
                        window.location.href = '/login';
                    });
                }
            } else {
                setUsuario(null);
                setRol(null);
            }
            setCargando(false);
        });

        // Registro de actividad del usuario
        let ultimo = 0;
        const registrar = () => {
            const n = Date.now();
            if (auth.currentUser && n - ultimo > 5000 && localStorage.getItem(CLAVE_EXP)) {
                ultimo = n;
                localStorage.setItem(CLAVE_ACTIVIDAD, String(n));
            }
        };
        const eventos = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
        eventos.forEach(e => window.addEventListener(e, registrar, { passive: true }));

        // Verificación periódica de vigencia del token e inactividad
        const intervaloAFK = setInterval(async () => {
            if (auth.currentUser) {
                const esValido = await validarVigenciaToken(auth.currentUser);
                if (!esValido) {
                    setUsuario(null);
                    setRol(null);
                    mostrarAlerta({
                        title: 'Sesión Expirada',
                        text: 'Tu tiempo límite de sesión ha caducado. Por favor ingresa nuevamente.',
                        icon: 'warning'
                    }).then(() => {
                        window.location.href = '/login';
                    });
                }
            }
        }, 30 * 1000);

        return () => {
            desuscribir();
            clearInterval(intervaloAFK);
            eventos.forEach(e => window.removeEventListener(e, registrar));
        };
    }, []);

    return (
        <AuthContext.Provider value={{ usuario, rol, cargando }}>
            {!cargando && children}
        </AuthContext.Provider>
    );
};
export const validarVigenciaToken = async (usuario: User): Promise<boolean> => {
    try {
        let exp = Number(localStorage.getItem(CLAVE_EXP));
        let act = Number(localStorage.getItem(CLAVE_ACTIVIDAD));

        if (!exp || !act) {
            // Sin registro: solo es un login nuevo si el token es el original (no renovado)
            const t = await usuario.getIdTokenResult();
            const esLoginNuevo = new Date(t.authTime).getTime() === new Date(t.issuedAtTime).getTime();
            if (!esLoginNuevo) {
                await cerrarSesion();
                return false;
            }
            exp = new Date(t.expirationTime).getTime();
            act = Date.now();
            localStorage.setItem(CLAVE_EXP, String(exp));
            localStorage.setItem(CLAVE_ACTIVIDAD, String(act));
        }

        if (Date.now() >= exp || Date.now() - act >= INACTIVIDAD_MS) {
            await cerrarSesion();
            return false;
        }
        return true;
    } catch (error) {
        console.error("Error al validar la sesión:", error);
        await cerrarSesion();
        return false;
    }
};

export const useAuth = () => {
    const context = React.useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth debe ser usado dentro de un AuthProvider");
    }
    return context;
};