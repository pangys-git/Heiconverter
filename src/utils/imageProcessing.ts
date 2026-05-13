/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import heic2any from 'heic2any';

export type ImageFormat = 'image/jpeg' | 'image/png';

export interface ResizeOption {
  label: string;
  width?: number;
  height?: number;
  scale?: number;
}

export const RESIZE_PRESETS: ResizeOption[] = [
  { label: 'Original', scale: 1 },
  { label: 'Small (800px)', width: 800 },
  { label: 'Medium (1200px)', width: 1200 },
  { label: 'Large (1920px)', width: 1920 },
  { label: '4K (3840px)', width: 3840 },
];

/**
 * Converts HEIC Blob to JPG/PNG Blob
 */
export async function convertHeicToStandard(
  file: Blob,
  format: ImageFormat = 'image/jpeg'
): Promise<Blob> {
  const result = await heic2any({
    blob: file,
    toType: format,
    quality: 0.9,
  });

  return Array.isArray(result) ? result[0] : result;
}

/**
 * Resizes an image Blob to a specific width/height or scale and re-encodes to a target format
 */
export async function resizeImage(
  blob: Blob,
  options: ResizeOption,
  targetFormat?: string
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);

    img.onload = () => {
      URL.revokeObjectURL(url);
      
      let targetWidth = img.width;
      let targetHeight = img.height;

      if (options.width) {
        targetWidth = options.width;
        targetHeight = (img.height / img.width) * targetWidth;
      } else if (options.scale) {
        targetWidth = img.width * options.scale;
        targetHeight = img.height * options.scale;
      }

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        reject(new Error('Failed to get canvas context'));
        return;
      }

      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      
      canvas.toBlob(
        (resizedBlob) => {
          if (resizedBlob) {
            resolve(resizedBlob);
          } else {
            reject(new Error('Canvas toBlob failed'));
          }
        },
        targetFormat || blob.type,
        0.9
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image for resizing'));
    };

    img.src = url;
  });
}
