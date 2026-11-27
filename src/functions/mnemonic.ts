// Định nghĩa kiểu cho kết quả của hàm encryptSeed
interface EncryptionResult {
    encrypted: number[];
    salt: number[];
    iv: number[];
}

// Hàm tạo khóa AES từ mật khẩu sử dụng PBKDF2
async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
    const keyMaterial = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(password),
        { name: "PBKDF2" },
        false,
        ["deriveBits", "deriveKey"]
    );
    return crypto.subtle.deriveKey(
        {
            name: "PBKDF2",
            salt: salt,
            iterations: 100000,
            hash: "SHA-256"
        },
        keyMaterial,
        { name: "AES-GCM", length: 256 },
        true,
        ["encrypt", "decrypt"]
    );
}

// Hàm mã hóa seed phrase
export async function encryptSeed(seed: string, password: string): Promise<EncryptionResult> {
    const salt: Uint8Array = crypto.getRandomValues(new Uint8Array(16));
    const iv: Uint8Array = crypto.getRandomValues(new Uint8Array(12));
    const key: CryptoKey = await deriveKey(password, salt);
    const encrypted: ArrayBuffer = await crypto.subtle.encrypt(
        {
            name: "AES-GCM",
            iv: iv,
        },
        key,
        new TextEncoder().encode(seed)
    );
    return {
        encrypted: Array.from(new Uint8Array(encrypted)),
        salt: Array.from(salt),
        iv: Array.from(iv),
    };
}

// Hàm giải mã seed phrase
export async function decryptSeed(
    encryptedData: number[],
    salt: number[],
    iv: number[],
    password: string
): Promise<string> {
    try {
        const key: CryptoKey = await deriveKey(password, new Uint8Array(salt));
        const decrypted: ArrayBuffer = await crypto.subtle.decrypt(
            {
                name: "AES-GCM",
                iv: new Uint8Array(iv),
            },
            key,
            new Uint8Array(encryptedData)
        );
        return new TextDecoder().decode(decrypted);
    } catch (error: unknown) {
        void error;
        throw new Error("Mật khẩu không đúng hoặc dữ liệu bị hỏng");
    }
}
