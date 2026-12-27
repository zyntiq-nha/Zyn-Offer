import imageCompression from 'browser-image-compression'

async function readErrorMessage(response: Response): Promise<string> {
    try {
        const contentType = response.headers.get('content-type') || ''
        if (contentType.includes('application/json')) {
            const errorData: any = await response.json()
            return errorData?.error || errorData?.message || JSON.stringify(errorData)
        }

        const text = await response.text()
        return text || `Request failed with status ${response.status}`
    } catch {
        return `Request failed with status ${response.status}`
    }
}

async function fetchWithTimeout(
    input: RequestInfo | URL,
    init: RequestInit,
    timeoutMs: number
): Promise<Response> {
    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs)

    try {
        return await fetch(input, {
            ...init,
            signal: controller.signal,
        })
    } finally {
        window.clearTimeout(timeoutId)
    }
}

// Server-side file upload helper with client-side compression
export class ServerFileUpload {
    // Aggressive compression settings for maximum free tier capacity
    private static COMPRESSION_OPTIONS = {
        maxSizeMB: 0.5, // Target 500KB max per image
        maxWidthOrHeight: 1600, // Reduce from 1920 to save more space
        useWebWorker: true,
        fileType: 'image/webp', // WebP gives best compression
        initialQuality: 0.7, // 70% quality - good balance
    }

    static async uploadFile(
        file: File,
        folder: string,
        userId: string,
        phone?: string
    ): Promise<{ url: string; path: string; error?: string }> {
        try {
            let fileToUpload = file

            // Compress image on client-side BEFORE uploading
            if (file.type.startsWith('image/')) {
                console.log('Original file size:', (file.size / 1024 / 1024).toFixed(2), 'MB')

                try {
                    const compressedFile = await imageCompression(file, this.COMPRESSION_OPTIONS)
                    console.log('Compressed file size:', (compressedFile.size / 1024 / 1024).toFixed(2), 'MB')
                    console.log('Compression ratio:', ((1 - compressedFile.size / file.size) * 100).toFixed(1), '% saved')

                    fileToUpload = compressedFile
                } catch (compressionError) {
                    console.warn('Client-side compression failed, using original:', compressionError)
                    // Continue with original file if compression fails
                }
            }

            // Convert file to base64
            const base64 = await this.fileToBase64(fileToUpload)

            // Send to server API
            const response = await fetchWithTimeout('/api/upload-file', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    fileData: base64,
                    fileName: fileToUpload.name,
                    contentType: fileToUpload.type,
                    folder,
                    userId,
                    phone
                })
            }, 60_000)

            if (!response.ok) {
                const message = await readErrorMessage(response)
                throw new Error(message || 'Upload failed')
            }

            const result = await response.json()
            return {
                url: result.url,
                path: result.path
            }

        } catch (error: any) {
            console.error('Upload failed:', error)
            return {
                url: '',
                path: '',
                error: error.message
            }
        }
    }

    private static fileToBase64(file: File): Promise<string> {
        return new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(reader.result as string)
            reader.onerror = reject
            reader.readAsDataURL(file)
        })
    }

    static validateFile(file: File): { valid: boolean; error?: string } {
        const isImage = file.type.startsWith('image/') || /\.(jpg|jpeg|png|heic|heif|webp)$/i.test(file.name)
        const MAX_SIZE = isImage ? 15 * 1024 * 1024 : 5 * 1024 * 1024 // 15MB for images (auto-compressed), 5MB for PDFs
        const ALLOWED_TYPES = [
            'image/jpeg',
            'image/jpg',
            'image/png',
            'image/heic',
            'image/heif',
            'image/webp', // Added WebP support
            'application/pdf'
        ]

        if (file.size > MAX_SIZE) {
            return {
                valid: false,
                error: isImage
                    ? 'Image size must be less than 15MB'
                    : 'PDF size must be less than 5MB'
            }
        }

        if (!ALLOWED_TYPES.includes(file.type) && !file.name.match(/\.(jpg|jpeg|png|heic|heif|webp|pdf)$/i)) {
            return { valid: false, error: 'Invalid file type. Allowed: JPG, PNG, HEIC, WebP, PDF' }
        }

        return { valid: true }
    }
}
