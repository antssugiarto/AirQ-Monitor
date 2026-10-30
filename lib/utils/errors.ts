export function translateError(errorMsg: string): string {
  if (!errorMsg) return "Terjadi kesalahan yang tidak diketahui."

  const msg = errorMsg.toLowerCase()

  // Authentication errors
  if (msg.includes("invalid login credentials")) return "Username atau password salah."
  if (msg.includes("email rate limit exceeded")) return "Terlalu banyak percobaan. Harap tunggu beberapa saat sebelum mencoba lagi."
  if (msg.includes("for security purposes, you can only request this after")) {
    const secondsMatch = errorMsg.match(/after (\d+) seconds/)
    if (secondsMatch) {
      return `Demi keamanan, Anda baru bisa meminta ulang setelah ${secondsMatch[1]} detik.`
    }
    return "Demi keamanan, harap tunggu beberapa saat sebelum meminta ulang."
  }

  // Password errors
  if (msg.includes("new password should be different from the old password")) return "Password baru harus berbeda dengan password lama."
  if (msg.includes("password should contain at least")) return "Password minimal harus berisi 8 karakter."
  if (msg.includes("password recovery requires an email")) return "Email diperlukan untuk pemulihan password."
  
  // User errors
  if (msg.includes("user already registered")) return "Pengguna dengan email ini sudah terdaftar."
  if (msg.includes("user not found")) return "Pengguna tidak ditemukan."

  // Default fallback (returns original if no translation matches)
  return errorMsg
}
