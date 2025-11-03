import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Send, Sun, Moon, Zap, User, RefreshCcw, Image as ImageIcon, Mic, X, Trash2, Edit2, History } from 'lucide-react';

// --- API Configuration ---
const apiKey = ""; // Leave as empty string. Canvas will inject the key at runtime.
const CHAT_MODEL = 'gemini-2.5-flash-preview-09-2025';
const CHAT_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${CHAT_MODEL}:generateContent?key=${apiKey}`;
const IMAGE_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${apiKey}`;

// System Instruction for Chat Mode
const CHAT_SYSTEM_PROMPT = "You are KRISH CHATBOT, an intelligent, helpful, and concise AI assistant. Your goal is to clear people's doubts by providing factual and informative answers. Always be friendly and prioritize clarity. You can process both text and image inputs.";

// Utility function to generate unique IDs
const generateUniqueId = () => Math.random().toString(36).substring(2, 9) + Date.now().toString(36);

// Utility function for exponential backoff retry logic
async function fetchWithRetry(url, options, maxRetries = 5) {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            const response = await fetch(url, options);
            if (!response.ok) {
                if (response.status === 429 || response.status >= 500) {
                    console.warn(`Attempt ${attempt + 1}: Received status ${response.status}. Retrying...`);
                    const delay = Math.pow(2, attempt) * 1000 + Math.random() * 1000;
                    await new Promise(resolve => setTimeout(resolve, delay));
                    continue;
                }
            }
            return response;
        } catch (error) {
            console.error(`Attempt ${attempt + 1}: Fetch failed:`, error);
            if (attempt === maxRetries - 1) throw error;
            const delay = Math.pow(2, attempt) * 1000 + Math.random() * 1000;
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
    throw new Error("API request failed after multiple retries.");
}

const Message = ({ message, isDark, onEdit, onDelete }) => {
    const isUser = message.role === 'user';
    const bgColor = isUser
        ? (isDark ? 'bg-indigo-600 text-white' : 'bg-blue-600 text-white')
        : (isDark ? 'bg-gray-700 text-gray-50' : 'bg-gray-200 text-gray-800');
    const IconComponent = isUser ? User : Zap;
    const iconColor = isUser ? 'text-white' : (isDark ? 'text-indigo-400' : 'text-blue-600');

    return (
        <div className={`flex max-w-[85%] sm:max-w-[70%] mb-4 ${isUser ? 'justify-end' : 'justify-start'}`}>
            <div className={`flex items-start ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
                
                {/* Icon Container */}
                <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${iconColor}`}>
                    <IconComponent size={20} />
                </div>

                {/* Message Content */}
                <div className={`mx-2 p-3 rounded-xl shadow-lg ${bgColor} space-y-2`}>
                    
                    {/* Display uploaded image if it exists */}
                    {message.imageData && (
                        <div className="mb-2 p-1 border-b border-opacity-30 border-current">
                            <img
                                src={message.imageData.data}
                                alt="User uploaded context"
                                className="w-full max-w-xs rounded-lg object-cover"
                            />
                            <p className="text-xs italic mt-1 opacity-80">Image Context</p>
                        </div>
                    )}
                    
                    {/* Text Content */}
                    {message.type === 'text' && (
                        <p className="whitespace-pre-wrap">{message.text}</p>
                    )}
                    
                    {/* Image Generation Result */}
                    {message.type === 'image_result' && message.imageUrl && (
                        <div className="flex flex-col items-center p-2">
                            <p className="text-sm font-semibold mb-2 italic">Image generated for: "{message.text}"</p>
                            <img
                                src={message.imageUrl}
                                alt={`Generated image for: ${message.text}`}
                                className="w-full max-w-sm rounded-lg shadow-xl object-cover"
                            />
                        </div>
                    )}

                    {/* Sources (for AI text messages) */}
                    {message.sources && message.sources.length > 0 && (
                        <div className="pt-2 border-t border-opacity-30 border-current text-xs">
                            <strong className="block mb-1 opacity-80">Sources:</strong>
                            <ul className="list-disc list-inside space-y-1">
                                {message.sources.slice(0, 3).map((source, index) => (
                                    <li key={index}>
                                        <a
                                            href={source.uri}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="hover:underline opacity-80"
                                            style={{ color: isUser ? 'white' : (isDark ? '#a5b4fc' : '#3b82f6') }}
                                        >
                                            {source.title.substring(0, 50)}...
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {/* Edit/Delete Buttons (for user messages only) */}
                    {isUser && (
                        <div className="flex space-x-2 pt-2 border-t border-opacity-30 border-current">
                            <button
                                onClick={() => onEdit(message)}
                                className="flex items-center text-xs font-medium text-white opacity-80 hover:opacity-100 transition"
                            >
                                <Edit2 size={12} className="mr-1" /> Edit
                            </button>
                            <button
                                onClick={() => onDelete(message.id)}
                                className="flex items-center text-xs font-medium text-red-300 opacity-80 hover:opacity-100 transition"
                            >
                                <Trash2 size={12} className="mr-1" /> Delete
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

const App = () => {
    const initialMessage = {
        id: generateUniqueId(),
        role: 'ai',
        type: 'text',
        text: "Hello! I'm KRISH CHATBOT. I can answer your questions (Chat Mode) or generate images (Image Mode). Upload an image or use the mic to start!",
        sources: []
    };
    const [theme, setTheme] = useState('dark');
    const [messages, setMessages] = useState([initialMessage]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState(null);
    const [chatMode, setChatMode] = useState('chat'); // 'chat' or 'image'
    const [uploadedImageFile, setUploadedImageFile] = useState(null);
    const [uploadedImageBase64, setUploadedImageBase64] = useState(null);
    const [isListening, setIsListening] = useState(false);
    const [editingMessageId, setEditingMessageId] = useState(null);

    const messagesEndRef = useRef(null);
    const imageInputRef = useRef(null);
    const isDark = theme === 'dark';

    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages, isLoading]);

    // Theme toggle function
    const toggleTheme = () => {
        setTheme(prevTheme => prevTheme === 'dark' ? 'light' : 'dark');
    };
    
    // Clear Chat History
    const handleClearHistory = () => {
        setMessages([initialMessage]);
        setError(null);
        setUploadedImageFile(null);
        setUploadedImageBase64(null);
        setEditingMessageId(null);
        setInput('');
    };

    // Handle Image File Selection
    const handleImageUpload = (event) => {
        const file = event.target.files[0];
        if (!file) return;

        if (file.size > 5 * 1024 * 1024) { // 5MB limit
            setError('Image file is too large (max 5MB).');
            return;
        }

        setUploadedImageFile(file);
        setError(null);
        
        // Convert file to Base64 for API
        const reader = new FileReader();
        reader.onloadend = () => {
            // Extract the base64 part (after "data:image/png;base64,")
            const base64String = reader.result.split(',')[1];
            setUploadedImageBase64(base64String);
        };
        reader.onerror = () => setError("Failed to read image file.");
        reader.readAsDataURL(file);
    };

    // Remove uploaded image
    const handleRemoveImage = () => {
        setUploadedImageFile(null);
        setUploadedImageBase64(null);
        if (imageInputRef.current) {
            imageInputRef.current.value = "";
        }
    };
    
    // --- Message Actions ---
    const handleDeleteMessage = (id) => {
        setMessages(prev => prev.filter(msg => msg.id !== id));
    };

    const handleEditMessage = (message) => {
        setInput(message.text);
        setEditingMessageId(message.id);
        // If editing a message that included an image, set up the image state as well
        if (message.imageData) {
            // Note: Since we don't have the original File object, we just set the base64 and clear it on send.
            setUploadedImageBase64(message.imageData.data.split(',')[1]);
            setUploadedImageFile({ name: 'Editing Image', type: message.imageData.mimeType }); 
        } else {
            handleRemoveImage();
        }
    };


    // --- Core AI Logic for Chat (Multimodal) ---
    const generateAIResponse = useCallback(async (userMessage, imageBase64, imageMimeType) => {
        setIsLoading(true);
        setError(null);

        // Prepare chat history: filter out images and map to required format
        const chatHistory = messages
            .filter(msg => msg.type === 'text' || msg.type === 'user') 
            .map(msg => ({
                role: msg.role === 'user' ? 'user' : 'model',
                parts: [{ text: msg.text }]
            }));

        const parts = [{ text: userMessage }];

        if (imageBase64 && imageMimeType) {
            parts.unshift({
                inlineData: {
                    mimeType: imageMimeType,
                    data: imageBase64,
                }
            });
        }
        
        const payload = {
            contents: [...chatHistory, { role: 'user', parts: parts }],
            tools: [{ "google_search": {} }],
            systemInstruction: { parts: [{ text: CHAT_SYSTEM_PROMPT }] },
        };

        try {
            const response = await fetchWithRetry(CHAT_API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const result = await response.json();
            const candidate = result.candidates?.[0];

            if (candidate && candidate.content?.parts?.[0]?.text) {
                const text = candidate.content.parts[0].text;
                let sources = [];
                const groundingMetadata = candidate.groundingMetadata;

                if (groundingMetadata && groundingMetadata.groundingAttributions) {
                    sources = groundingMetadata.groundingAttributions
                        .map(attribution => ({
                            uri: attribution.web?.uri,
                            title: attribution.web?.title || 'External Source',
                        }))
                        .filter(source => source.uri);
                }

                setMessages(prevMessages => [...prevMessages, { id: generateUniqueId(), role: 'ai', type: 'text', text, sources }]);
            } else {
                const errorMessage = result.error?.message || 'An unexpected error occurred while processing the response.';
                setError(`Chat API Error: ${errorMessage}`);
                setMessages(prevMessages => [...prevMessages, { id: generateUniqueId(), role: 'ai', type: 'text', text: `Sorry, I ran into an error. ${errorMessage}` }]);
            }
        } catch (e) {
            console.error("Chat fetch error:", e);
            setError(`Chat Network Error: ${e.message}. Please check your connection or try again.`);
            setMessages(prevMessages => [...prevMessages, { id: generateUniqueId(), role: 'ai', type: 'text', text: `Sorry, I couldn't connect to the chat service. Please try again.` }]);
        } finally {
            setIsLoading(false);
        }
    }, [messages]);

    // --- Core AI Logic for Image Generation ---
    const generateImage = useCallback(async (prompt) => {
        setIsLoading(true);
        setError(null);
        
        // Add user image prompt message
        setMessages(prev => [...prev, { id: generateUniqueId(), role: 'user', type: 'text', text: prompt }]);

        const payload = { 
            instances: { prompt: prompt }, 
            parameters: { "sampleCount": 1} 
        };

        try {
            const response = await fetchWithRetry(IMAGE_API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const result = await response.json();

            if (result.predictions && result.predictions.length > 0 && result.predictions[0].bytesBase64Encoded) {
                const imageUrl = `data:image/png;base64,${result.predictions[0].bytesBase64Encoded}`;
                setMessages(prevMessages => [...prevMessages, { 
                    id: generateUniqueId(), 
                    role: 'ai', 
                    type: 'image_result', 
                    text: prompt, 
                    imageUrl 
                }]);
            } else {
                const errorMessage = result.error?.message || 'Failed to generate image. Please try a different prompt.';
                setError(`Image API Error: ${errorMessage}`);
                setMessages(prevMessages => [...prevMessages, { id: generateUniqueId(), role: 'ai', type: 'text', text: `Image generation failed: ${errorMessage}` }]);
            }

        } catch (e) {
            console.error("Image fetch error:", e);
            setError(`Image Network Error: ${e.message}. Please check your connection or try again.`);
            setMessages(prevMessages => [...prevMessages, { id: generateUniqueId(), role: 'ai', type: 'text', text: `Sorry, I couldn't connect to the image service. Please try again.` }]);
        } finally {
            setIsLoading(false);
        }
    }, []);

    // --- Voice Recognition Logic ---
    const startListening = () => {
        if (!Recognition) {
            setError("Speech Recognition is not supported by this browser.");
            return;
        }

        const recognition = new Recognition();
        recognition.interimResults = false;
        recognition.lang = 'en-US';
        setIsListening(true);
        setError(null);
        
        recognition.start();

        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            setInput(transcript);
        };

        recognition.onerror = (event) => {
            console.error('Speech recognition error:', event.error);
            setError(`Voice Error: ${event.error}`);
            setIsListening(false);
        };

        recognition.onend = () => {
            setIsListening(false);
        };
    };

    // Handles user message submission
    const handleSendMessage = (e) => {
        e.preventDefault();
        if (!input.trim() || isLoading) return;

        const userMessage = input.trim();
        const currentEditingId = editingMessageId; 
        
        // 1. If editing, remove the old message first
        if (currentEditingId) {
            setMessages(prev => prev.filter(msg => msg.id !== currentEditingId));
            setEditingMessageId(null);
        }

        const imageMimeType = uploadedImageFile?.type;
        const base64DataUrl = uploadedImageBase64 ? `data:${imageMimeType};base64,${uploadedImageBase64}` : null;
        
        // Reset input fields
        setInput('');
        handleRemoveImage();
        
        if (chatMode === 'chat') {
            // 2. Add the new user message (with image data if applicable)
            setMessages(prevMessages => {
                const newMessage = { 
                    id: currentEditingId || generateUniqueId(), // Use old ID if editing
                    role: 'user', 
                    type: 'text', 
                    text: userMessage, 
                    sources: [], 
                    imageData: base64DataUrl ? { mimeType: imageMimeType, data: base64DataUrl } : null 
                };
                const newMessages = [...prevMessages, newMessage];
                
                // 3. Generate response with image context
                generateAIResponse(userMessage, uploadedImageBase64, imageMimeType);
                return newMessages;
            });
        } else if (chatMode === 'image') {
            generateImage(userMessage);
        }
    };

    // Styling helpers
    const modeButtonClass = (mode) => `p-3 rounded-xl flex-1 text-sm font-semibold transition-colors duration-200 focus:outline-none ${
        chatMode === mode
            ? (isDark ? 'bg-indigo-600 text-white shadow-lg' : 'bg-blue-600 text-white shadow-lg')
            : (isDark ? 'bg-gray-700 hover:bg-gray-600 text-gray-300' : 'bg-white hover:bg-gray-200 text-gray-700 border border-gray-300')
    }`;

    return (
        <div className={`${isDark ? 'dark bg-gray-900 text-gray-50' : 'bg-gray-100 text-gray-900'} min-h-screen font-sans transition-colors duration-300 flex flex-col items-center p-0 sm:p-4`}>
            {/* Main Chat Container - Mobile First */}
            <div className="w-full h-screen sm:h-[90vh] sm:max-h-[900px] sm:max-w-2xl flex flex-col rounded-none sm:rounded-2xl shadow-2xl overflow-hidden">

                {/* Header */}
                <header className={`flex items-center justify-between p-4 shadow-md ${isDark ? 'bg-gray-800' : 'bg-white'}`}>
                    <h1 className="text-xl font-extrabold flex items-center">
                        <Zap className={`mr-2 ${isDark ? 'text-indigo-400' : 'text-blue-600'}`} size={24} />
                        KRISH CHATBOT
                    </h1>
                    <div className="flex space-x-2">
                         {/* Clear History Button */}
                        <button
                            onClick={handleClearHistory}
                            className={`p-2 rounded-full transition-colors duration-200 focus:outline-none ${isDark ? 'bg-gray-700 hover:bg-gray-600 text-red-400' : 'bg-gray-100 hover:bg-gray-200 text-red-600'}`}
                            aria-label="Clea