import {
  EmailAuthProvider, reauthenticateWithCredential, updatePassword, sendPasswordResetEmail,
} from 'firebase/auth'
import { auth } from '@/services/firebase'

export async function changePassword(uid, current, next) {
  const user = auth.currentUser
  if (!user?.email || user.uid !== uid) throw new Error('Sesión inválida')
  const credential = EmailAuthProvider.credential(user.email, current)
  await reauthenticateWithCredential(user, credential)
  if (auth.currentUser !== user) throw new Error('Sesión modificada')
  await updatePassword(user, next)
}

export async function requestPasswordReset(email) {
  auth.languageCode = 'es'
  try {
    await sendPasswordResetEmail(auth, email.trim())
  } catch (error) {
    // La respuesta visible debe ser igual para cuentas existentes y desconocidas.
    if (!['auth/user-not-found', 'auth/user-disabled'].includes(error.code)) throw error
  }
}

export function passwordError(code) {
  switch (code) {
    case 'auth/invalid-email':
      return 'Revisa la dirección de correo electrónico.'
    case 'auth/too-many-requests':
      return 'Hay demasiados intentos. Espera unos minutos antes de volver a intentarlo.'
    case 'auth/network-request-failed':
      return 'Comprueba tu conexión e inténtalo de nuevo.'
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'La contraseña actual es incorrecta.'
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'Prueba una contraseña más larga que combine mayúsculas, minúsculas, números y símbolos.'
    case 'auth/requires-recent-login':
    case 'auth/user-token-expired':
      return 'Vuelve a iniciar sesión para cambiar la contraseña.'
    default:
      return 'No se pudo completar la solicitud. Inténtalo de nuevo.'
  }
}
