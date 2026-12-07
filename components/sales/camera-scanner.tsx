'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type DetectedBarcode = { rawValue?: string };
type BarcodeDetectorInstance = {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
};
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorInstance;

export function CameraScanner({ onDetected }: { onDetected: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<string>('Apuntá la cámara al código de barras.');
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    async function start() {
      const Detector = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
        .BarcodeDetector;

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('Este navegador no permite acceso a la cámara.');
        return;
      }
      if (!Detector) {
        setStatus('Escaneo nativo por cámara disponible en Chrome/Edge/Android.');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setStatus('Buscando código de barras...');

        const detector = new Detector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'],
        });

        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const code = codes[0]?.rawValue?.trim();
            if (code) {
              onDetected(code);
              setOpen(false);
              return;
            }
          } catch {
            // Keep scanning next frame.
          }
          rafId = window.requestAnimationFrame(() => {
            void tick();
          });
        };

        rafId = window.requestAnimationFrame(() => {
          void tick();
        });
      } catch {
        setStatus('No se pudo abrir la cámara. Revisá los permisos del navegador.');
      }
    }

    void start();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [onDetected, open]);

  return (
    <>
      <Button
        aria-label="Escanear con cámara"
        className="h-14 shrink-0 px-4"
        onClick={() => setOpen(true)}
        title="Escanear con cámara"
        type="button"
        variant="outline"
      >
        <Camera className="size-5" />
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="max-w-md sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
              Escanear código
            </DialogTitle>
            <DialogDescription>{status}</DialogDescription>
          </DialogHeader>
          <div className="overflow-hidden rounded-[10px] border border-border bg-obsidian">
            <video
              autoPlay
              className="aspect-video w-full object-cover"
              muted
              playsInline
              ref={videoRef}
            />
          </div>
          <Button onClick={() => setOpen(false)} type="button" variant="outline">
            Cerrar
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
