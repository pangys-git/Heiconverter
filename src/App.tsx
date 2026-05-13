/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useCallback, useEffect, type DragEvent, type ChangeEvent } from 'react';
import { 
  Upload, 
  Image as ImageIcon, 
  Download, 
  X, 
  Check, 
  ChevronRight, 
  ChevronLeft,
  Loader2,
  FileImage,
  Settings2,
  Maximize2,
  LayoutGrid,
  Square,
  FileArchive
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import JSZip from 'jszip';
import { 
  convertHeicToStandard, 
  resizeImage, 
  RESIZE_PRESETS, 
  type ImageFormat, 
  type ResizeOption 
} from './utils/imageProcessing';

interface ProcessedFile {
  id: string;
  originalName: string;
  originalBlob: Blob;
  previewUrl: string;
  convertedBlob?: Blob;
  status: 'idle' | 'converting' | 'complete' | 'error';
  error?: string;
}

export default function App() {
  const [files, setFiles] = useState<ProcessedFile[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedFormat, setSelectedFormat] = useState<ImageFormat>('image/jpeg');
  const [selectedResize, setSelectedResize] = useState<ResizeOption>(RESIZE_PRESETS[0]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [viewMode, setViewMode] = useState<'single' | 'grid'>('single');

  const activeFile = files[currentIndex];

  // Reset zoom when switching files
  useEffect(() => {
    setZoom(1);
  }, [currentIndex]);

  const handleFiles = useCallback(async (newFiles: File[]) => {
    const freshFiles: ProcessedFile[] = await Promise.all(
      newFiles.map(async (file) => {
        const id = Math.random().toString(36).substring(7);
        let previewUrl = '';
        
        // For non-HEIC, we can show instant preview
        if (!file.name.toLowerCase().endsWith('.heic')) {
          previewUrl = URL.createObjectURL(file);
        }

        return {
          id,
          originalName: file.name,
          originalBlob: file,
          previewUrl,
          status: 'idle',
        } as ProcessedFile;
      })
    );

    setFiles((prev) => [...prev, ...freshFiles]);
  }, []);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const droppedFiles = Array.from(e.dataTransfer.files);
    handleFiles(droppedFiles);
  };

  const onFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      handleFiles(Array.from(e.target.files));
    }
  };

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const filtered = prev.filter(f => {
        if (f.id === id && f.previewUrl) URL.revokeObjectURL(f.previewUrl);
        return f.id !== id;
      });
      if (currentIndex >= filtered.length) setCurrentIndex(Math.max(0, filtered.length - 1));
      return filtered;
    });
  };

  // Auto-convert HEIC to previewable format for selected file
  useEffect(() => {
    let isMounted = true;
    if (activeFile && activeFile.originalName.toLowerCase().endsWith('.heic') && !activeFile.previewUrl) {
      const loadPreview = async () => {
        try {
          // Use heic2any with lower quality for fast preview
          const result = await convertHeicToStandard(activeFile.originalBlob, 'image/jpeg');
          // For preview, we don't need full quality
          const resizedPreview = await resizeImage(result, { label: 'preview', width: 1200 }, 'image/jpeg');
          const url = URL.createObjectURL(resizedPreview);
          
          if (isMounted) {
            setFiles(prev => prev.map(f => f.id === activeFile.id ? { ...f, previewUrl: url } : f));
          }
        } catch (err) {
          console.error('Preview error', err);
          if (isMounted) {
            setFiles(prev => prev.map(f => f.id === activeFile.id ? { ...f, status: 'error', error: 'Preview failed' } : f));
          }
        }
      };
      loadPreview();
    }
    return () => { isMounted = false; };
  }, [activeFile?.id]);

  const processAll = async () => {
    setIsProcessing(true);
    const updatedFiles = [...files];

    for (let i = 0; i < updatedFiles.length; i++) {
      const file = updatedFiles[i];
      if (file.status === 'complete') continue;

      try {
        setFiles(prev => prev.map((f, idx) => idx === i ? { ...f, status: 'converting' } : f));
        
        let targetBlob = file.originalBlob;
        
        // Convert if HEIC
        if (file.originalName.toLowerCase().endsWith('.heic')) {
          targetBlob = await convertHeicToStandard(targetBlob, selectedFormat);
        } else if (selectedFormat !== file.originalBlob.type) {
          // Logic for converting other formats if needed, but heic2any is specific
          // For simple demo, we'll assume standard formats can be re-encoded by resize step
        }

        // Always run through resize logic (it now handles format conversion via re-encoding)
        const resized = await resizeImage(targetBlob, selectedResize, selectedFormat);
        
        setFiles(prev => prev.map((f, idx) => idx === i ? { 
          ...f, 
          status: 'complete', 
          convertedBlob: resized 
        } : f));

      } catch (err) {
        setFiles(prev => prev.map((f, idx) => idx === i ? { 
          ...f, 
          status: 'error', 
          error: 'Conversion failed' 
        } : f));
      }
    }
    setIsProcessing(false);
  };

  const downloadAllAsZip = async () => {
    const readyFiles = files.filter(f => f.status === 'complete' && f.convertedBlob);
    if (readyFiles.length === 0) return;

    setIsZipping(true);
    try {
      const zip = new JSZip();
      const ext = selectedFormat.split('/')[1] === 'jpeg' ? 'jpg' : selectedFormat.split('/')[1];

      readyFiles.forEach((file) => {
        const nameWithoutExt = file.originalName.includes('.') 
          ? file.originalName.substring(0, file.originalName.lastIndexOf('.'))
          : file.originalName;
        zip.file(`${nameWithoutExt}.${ext}`, file.convertedBlob!);
      });

      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = `converted_photos_${new Date().getTime()}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('ZIP error', err);
    } finally {
      setIsZipping(false);
    }
  };

  const downloadFile = (file: ProcessedFile) => {
    if (!file.convertedBlob) return;
    const url = URL.createObjectURL(file.convertedBlob);
    const a = document.createElement('a');
    let ext = selectedFormat.split('/')[1];
    if (ext === 'jpeg') ext = 'jpg';
    const nameWithoutExt = file.originalName.includes('.') 
      ? file.originalName.substring(0, file.originalName.lastIndexOf('.'))
      : file.originalName;
    a.href = url;
    a.download = `${nameWithoutExt}_converted.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-slate-800 font-sans flex flex-col selection:bg-blue-100 h-screen overflow-hidden">
      {/* Header / Nav Bar */}
      <nav className="h-12 bg-white border-b border-slate-200 flex items-center justify-between px-4 shrink-0 z-30">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-blue-600 rounded flex items-center justify-center">
              <ImageIcon className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="font-semibold text-slate-900 tracking-tight">HEIC Vision Pro</span>
          </div>
          <div className="hidden md:flex gap-4 text-xs font-medium text-slate-600">
            <button className="hover:text-blue-600 transition-colors">File</button>
            <button className="hover:text-blue-600 transition-colors">Edit</button>
            <button className="hover:text-blue-600 transition-colors">View</button>
            <button className="hover:text-blue-600 transition-colors">Help</button>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200 mr-2">
            <button 
              onClick={() => setViewMode('single')}
              className={`p-1 rounded transition-all ${viewMode === 'single' ? 'bg-white shadow-sm text-blue-600' : 'text-slate-400 hover:text-slate-600'}`}
              title="Single View"
            >
              <Square className="w-4 h-4" />
            </button>
            <button 
              onClick={() => setViewMode('grid')}
              className={`p-1 rounded transition-all ${viewMode === 'grid' ? 'bg-white shadow-sm text-blue-600' : 'text-slate-400 hover:text-slate-600'}`}
              title="Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
          <div className="hidden sm:block text-[10px] bg-slate-100 px-2 py-1 rounded border border-slate-200 text-slate-500 font-bold uppercase tracking-tight">
            v2.4.1 Stable
          </div>
          <div className="flex gap-1">
            <div className="w-8 h-8 flex items-center justify-center hover:bg-slate-100 rounded text-slate-400">&minus;</div>
            <div className="w-8 h-8 flex items-center justify-center hover:bg-slate-100 rounded text-slate-400">▢</div>
            <div className="w-8 h-8 flex items-center justify-center hover:bg-red-500 hover:text-white rounded text-slate-400 transition-colors">&times;</div>
          </div>
        </div>
      </nav>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        <main className="flex-1 flex flex-col p-6 overflow-hidden relative">
          {files.length === 0 ? (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={onDrop}
              className="flex-1 bg-slate-200 rounded-xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 group cursor-pointer hover:border-blue-400 transition-colors"
              onClick={() => document.querySelector<HTMLInputElement>('input[type="file"]')?.click()}
            >
              <div className="w-16 h-16 bg-white rounded-2xl shadow-sm flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <Upload className="w-8 h-8 text-slate-400 group-hover:text-blue-500" />
              </div>
              <h2 className="text-xl font-bold text-slate-600 mb-2">Drop HEIC photos here</h2>
              <p className="text-sm font-medium text-slate-500">or click to browse local files</p>
              <input type="file" multiple accept=".heic,.jpg,.jpeg,.png" onChange={onFileSelect} className="hidden" />
            </motion.div>
          ) : (
            <div className="flex-1 flex flex-col overflow-hidden">
              {viewMode === 'single' ? (
                <>
                  {/* Viewer Stage */}
                  <div 
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={onDrop}
                    className="flex-1 bg-slate-200 rounded-xl border border-slate-300 relative flex flex-col items-center justify-center overflow-hidden p-6 shadow-inner"
                  >
                    <div className="w-full h-full bg-white rounded shadow-2xl overflow-hidden flex flex-col">
                      {/* File Label Bar */}
                      <div className="h-10 bg-slate-50 border-b border-slate-100 flex items-center px-4 justify-between shrink-0">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-tight">{activeFile?.originalName}</span>
                        <div className="flex gap-2">
                          <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded font-bold uppercase">HEIC SOURCE</span>
                          {activeFile?.status === 'complete' && (
                            <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded font-bold uppercase">PROCESSED</span>
                          )}
                        </div>
                      </div>
                      
                      {/* Image Display */}
                      <div className="flex-1 flex items-center justify-center bg-slate-100 bg-dot-pattern relative">
                        <AnimatePresence mode="wait">
                          {activeFile?.previewUrl ? (
                            <motion.div
                              key={activeFile.id}
                              initial={{ opacity: 0, scale: 0.98 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 1.02 }}
                              className="w-full h-full flex items-center justify-center p-8 overflow-auto scrollbar-hide"
                            >
                              <img
                                src={activeFile.previewUrl}
                                alt={activeFile.originalName}
                                style={{ 
                                  transform: `scale(${zoom})`, 
                                  transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                                  cursor: zoom > 1 ? 'grab' : 'default'
                                }}
                                className="max-w-full max-h-full object-contain shadow-lg origin-center"
                              />
                            </motion.div>
                          ) : (
                            <div className="flex flex-col items-center gap-3">
                              <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Rendering...</p>
                            </div>
                          )}
                        </AnimatePresence>

                        {/* Quick Nav Overlay */}
                        <div className="absolute inset-x-4 flex items-center justify-between pointer-events-none opacity-0 hover:opacity-100 transition-opacity">
                          <button 
                            onClick={() => setCurrentIndex(prev => Math.max(0, prev - 1))}
                            disabled={currentIndex === 0}
                            className="p-3 rounded-full bg-black/50 text-white hover:bg-black/70 transition-all pointer-events-auto disabled:hidden"
                          >
                            <ChevronLeft className="w-5 h-5" />
                          </button>
                          <button 
                            onClick={() => setCurrentIndex(prev => Math.min(files.length - 1, prev + 1))}
                            disabled={currentIndex === files.length - 1}
                            className="p-3 rounded-full bg-black/50 text-white hover:bg-black/70 transition-all pointer-events-auto disabled:hidden"
                          >
                            <ChevronRight className="w-5 h-5" />
                          </button>
                        </div>

                        <div className="absolute bottom-4 right-4 bg-black/60 text-white text-[10px] px-2 py-1 rounded backdrop-blur font-mono">
                          {activeFile?.originalBlob.size ? (activeFile.originalBlob.size / (1024 * 1024)).toFixed(2) : '0'} MB
                        </div>
                      </div>
                    </div>

                    {/* Toolbar under image */}
                    <div className="h-16 flex items-center justify-center gap-4 mt-4 shrink-0">
                      <button 
                        onClick={() => setZoom(prev => Math.min(prev + 0.5, 3))}
                        className="w-10 h-10 rounded-full bg-white border border-slate-300 shadow-sm flex items-center justify-center text-slate-600 hover:border-blue-500 hover:text-blue-600 transition-all active:scale-95"
                      >
                        <Maximize2 className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => setZoom(prev => Math.max(prev - 0.5, 0.5))}
                        className="w-10 h-10 rounded-full bg-white border border-slate-300 shadow-sm flex items-center justify-center text-slate-600 hover:border-blue-500 hover:text-blue-600 transition-all active:scale-95 text-lg font-bold"
                      >
                        &minus;
                      </button>
                      <div className="h-8 w-px bg-slate-300 mx-2"></div>
                      <button 
                        onClick={() => setZoom(1)}
                        className="px-4 h-10 bg-white border border-slate-300 shadow-sm rounded-lg flex items-center gap-2 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-all active:scale-95"
                      >
                        <span>Zoom</span>
                        <span className="bg-slate-100 px-1.5 rounded text-[10px] font-mono">{Math.round(zoom * 100)}%</span>
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex-1 bg-slate-50 rounded-xl border border-slate-200 overflow-y-auto p-8 scrollbar-hide">
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                    {files.map((file, idx) => (
                      <div 
                        key={file.id} 
                        onClick={() => {
                          setCurrentIndex(idx);
                          setViewMode('single');
                        }}
                        className={`group relative bg-white rounded-2xl p-2 border-2 transition-all cursor-pointer hover:shadow-xl ${currentIndex === idx ? 'border-blue-500 ring-4 ring-blue-50' : 'border-transparent'}`}
                      >
                         <div className="aspect-square bg-slate-100 rounded-xl overflow-hidden mb-3">
                           {file.previewUrl ? (
                             <img src={file.previewUrl} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                           ) : (
                             <div className="w-full h-full flex flex-col items-center justify-center text-slate-300">
                               <Loader2 className="w-8 h-8 animate-spin mb-2" />
                               <span className="text-[10px] font-bold uppercase tracking-widest">Loading</span>
                             </div>
                           )}
                         </div>
                         <div className="px-1">
                           <p className="text-xs font-bold text-slate-700 truncate">{file.originalName}</p>
                           <p className="text-[10px] text-slate-400 font-mono mt-0.5">{(file.originalBlob.size / (1024 * 1024)).toFixed(1)} MB</p>
                         </div>
                         
                         {file.status === 'complete' && (
                           <div className="absolute top-4 right-4 bg-emerald-500 text-white rounded-full p-1.5 shadow-lg">
                             <Check className="w-4 h-4" />
                           </div>
                         )}
                      </div>
                    ))}
                    
                    <label className="aspect-square rounded-2xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center cursor-pointer hover:border-blue-400 hover:bg-white transition-colors group">
                       <Upload className="w-6 h-6 text-slate-300 group-hover:text-blue-400 mb-2" />
                       <span className="text-[10px] font-bold text-slate-400 group-hover:text-blue-500">ADD MORE</span>
                       <input type="file" multiple accept=".heic,.jpg,.jpeg,.png" onChange={onFileSelect} className="hidden" />
                    </label>
                  </div>
                </div>
              )}

              {/* Thumbnails Strip */}
              <div className="h-24 flex gap-3 overflow-x-auto py-4 px-1 scrollbar-hide shrink-0">
                {files.map((file, idx) => (
                  <button
                    key={file.id}
                    onClick={() => setCurrentIndex(idx)}
                    className={`relative flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 transition-all ${
                      idx === currentIndex ? 'border-blue-500 ring-2 ring-blue-100 shadow-lg' : 'border-white hover:border-slate-200'
                    }`}
                  >
                    {file.previewUrl ? (
                      <img src={file.previewUrl} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-slate-50 flex items-center justify-center">
                        <FileImage className="w-5 h-5 text-slate-300" />
                      </div>
                    )}
                    {file.status === 'complete' && (
                      <div className="absolute top-1 right-1">
                        <Check className="w-3.5 h-3.5 text-white bg-emerald-500 rounded-full p-0.5" />
                      </div>
                    )}
                  </button>
                ))}
                
                <label className="flex-shrink-0 w-16 h-16 rounded-lg border-2 border-dashed border-slate-300 flex items-center justify-center cursor-pointer hover:border-blue-400 hover:bg-white transition-colors group">
                   <Upload className="w-5 h-5 text-slate-300 group-hover:text-blue-400" />
                   <input type="file" multiple accept=".heic,.jpg,.jpeg,.png" onChange={onFileSelect} className="hidden" />
                </label>
              </div>
            </div>
          )}
        </main>

        {/* Sidebar */}
        <aside className="w-80 bg-white border-l border-slate-200 flex flex-col shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.02)] z-20 overflow-hidden">
          <div className="p-6 flex flex-col gap-8 flex-1 overflow-y-auto scrollbar-hide">
            {/* Settings */}
            <div>
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-widest mb-6">Workflow Settings</h2>
              <div className="space-y-6">
                {/* Format */}
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Output Format</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['image/jpeg', 'image/png'] as ImageFormat[]).map((format) => (
                      <button
                        key={format}
                        onClick={() => setSelectedFormat(format)}
                        className={`py-2 text-xs font-bold rounded border transition-all ${
                          selectedFormat === format 
                            ? 'bg-blue-50 border-blue-200 text-blue-700' 
                            : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                        }`}
                      >
                        {format.split('/')[1].toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Resize */}
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Resolution</label>
                  <div className="space-y-1.5">
                    {RESIZE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        onClick={() => setSelectedResize(preset)}
                        className={`w-full flex items-center justify-between px-4 py-2.5 rounded-lg border text-xs font-semibold transition-all ${
                          selectedResize.label === preset.label
                            ? 'bg-slate-50 border-blue-200 text-blue-700 shadow-sm'
                            : 'bg-white border-transparent text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        <span>{preset.label}</span>
                        {selectedResize.label === preset.label && <div className="w-1.5 h-1.5 rounded-full bg-blue-600"></div>}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Queue Summary */}
            <div>
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-widest mb-4">Batch Queue</h2>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-4">
                <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-tight">
                  <span className="text-slate-500">Pending items</span>
                  <span className="text-slate-900 font-bold">{files.filter(f => f.status !== 'complete').length}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-tight">
                  <span className="text-slate-500">Completed</span>
                  <span className="text-emerald-600 font-bold">{files.filter(f => f.status === 'complete').length}</span>
                </div>
                <div className="w-full h-1 bg-slate-200 rounded-full overflow-hidden">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${(files.filter(f => f.status === 'complete').length / files.length) * 100 || 0}%` }}
                    className="h-full bg-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Global Actions */}
            <div className="mt-auto pt-4 border-t border-slate-100 flex flex-col gap-3">
              <button
                onClick={processAll}
                disabled={isProcessing || files.length === 0}
                className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-lg shadow-blue-200 flex items-center justify-center gap-2 transition-all active:scale-95 disabled:bg-slate-300 disabled:shadow-none"
              >
                {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
                {isProcessing ? 'Processing...' : 'Run All Conversions'}
              </button>

              {files.some(f => f.status === 'complete') && (
                <button
                  onClick={downloadAllAsZip}
                  disabled={isZipping}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-lg shadow-emerald-200 flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50"
                >
                  {isZipping ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileArchive className="w-4 h-4" />}
                  Download All (ZIP)
                </button>
              )}

              <button
                onClick={() => setFiles([])}
                className="w-full py-2.5 bg-white border border-slate-200 text-slate-600 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-slate-50 transition-all"
              >
                Clear Queue
              </button>
            </div>
          </div>

          {/* Quick Info Bar */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/50">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded bg-slate-200 flex items-center justify-center shrink-0">
                <FileImage className="w-4 h-4 text-slate-400" />
              </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Active Image</div>
                        <div className="text-[11px] text-slate-600 truncate font-medium">
                          {activeFile?.originalName || 'No Selection'}
                          {activeFile?.status === 'error' && <span className="ml-2 text-red-500 font-bold">(!) {activeFile.error}</span>}
                        </div>
                      </div>
              {activeFile?.status === 'complete' && (
                <button 
                  onClick={() => downloadFile(activeFile)}
                  className="text-blue-600 text-[10px] font-bold hover:underline"
                >
                  SAVE
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Footer Status Bar */}
      <footer className="h-8 bg-slate-100 border-t border-slate-200 flex items-center px-4 justify-between shrink-0 z-30">
        <div className="flex gap-4 items-center">
          <div className="flex items-center gap-1.5">
            <div className={`w-2 h-2 rounded-full ${isProcessing ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`}></div>
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight">
              {isProcessing ? 'Processing' : 'System Ready'}
            </span>
          </div>
          <div className="w-px h-3 bg-slate-300"></div>
          <span className="text-[10px] text-slate-400 font-mono tracking-tighter">
            {files.length} FILE(S) IN MEMORY
          </span>
        </div>
        <div className="flex gap-4 text-[10px] font-bold text-slate-400 uppercase tracking-tight">
          <span className="flex items-center gap-1">CPU: 4%</span>
          <span className="flex items-center gap-1">RAM: 128MB</span>
        </div>
      </footer>
    </div>
  );
}
