// subdom-server/src/utils/fileSanitize.ts
//
// Санитизация имени файла + очистка метаданных контента перед тем, как
// файл станет частью неизменяемого TON Storage bag'а (см. Log.md
// 2026-11-28, POST /api/storage/finalize). Платформа отвечает за то, что
// через неё публикуется в блокчейн — отсюда два отдельных требования:
//  1. Имя файла не должно нести инъекцию (markdown/HTML в уведомлениях,
//     маскировку расширения через bidi-управляющие символы) и не должно
//     попадать во внешние инструменты как что-то похожее на флаг
//     командной строки.
//  2. Метаданные самого контента (EXIF/GPS у фото, ID3 у аудио, автор/
//     компания у документов и т.п.) не должны утекать вместе с файлом —
//     TON Storage в т.ч. используется анонимно, раскрытие таких полей
//     деанонимизирует того, кто залил файл.
//
// Инструменты — self-hosted бинарники, зашитые в Dockerfile конкретной
// версией (не через apt — см. Dockerfile). Никакого обращения к внешнему
// API на рантайме — если бинарник недоступен, ошибка просто блокирует
// конкретную заливку (fail-closed), а не весь сервис.

import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';

const EXEC_TIMEOUT_MS = 120_000;

// Невидимые/направление-меняющие юникод-символы — классический приём
// маскировки реального расширения файла (например RTLO, U+202E, заставляет
// "exe.mp3" визуально читаться как "mp3.exe" или наоборот).
const BIDI_AND_ZERO_WIDTH_RE = /[​-‏‪-‮⁠-⁤﻿]/gu;

// Буквы любого языка, цифры, пробел, точка, дефис, подчёркивание, круглые
// скобки — последние явно разрешены по запросу юзера (2026-12-06): обычное
// дело в названиях фильмов/треков указывать год или пояснение в скобках,
// например "Movie Title (2010).mp4". Безопасно даже с учётом execFile —
// все внешние тулы здесь вызываются с массивом аргументов, не шелл-строкой
// (см. runExec ниже), так что скобки не могут быть интерпретированы как
// что-либо, кроме буквальных символов имени файла.
const ALLOWED_FILENAME_RE = /^[\p{L}\p{N} ._()-]+$/u;
const MAX_FILENAME_LENGTH = 180;

/**
 * Возвращает безопасное имя файла или null, если имя не проходит allowlist
 * после удаления управляющих/bidi-символов. path.basename() применяется
 * дополнительно к тому, что уже делает вызывающий код — не замена, а
 * усиление той же защиты от directory traversal.
 */
export function sanitizeFileName(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.normalize('NFC').replace(BIDI_AND_ZERO_WIDTH_RE, '').trim();
  const base = path.basename(cleaned);
  if (!base || base.length > MAX_FILENAME_LENGTH) return null;
  if (!ALLOWED_FILENAME_RE.test(base)) return null;
  return base;
}

const IMAGE_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.tiff', '.tif', '.gif', '.bmp',
]);
const AV_EXTENSIONS = new Set([
  '.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg', '.opus', '.mp4', '.mov', '.mkv', '.webm', '.avi',
]);
const PDF_EXTENSIONS = new Set(['.pdf']);
// OOXML (Office Open XML) — DOCX/XLSX/PPTX — на самом деле ZIP-архивы с
// известной структурой; автор/компания/ревизии лежат в docProps/*.xml.
// Обрабатываем напрямую через adm-zip (чистый JS, без нового бинарника и
// без парсинга содержимого XML — просто удаляем целиком известные файлы
// из архива), а не через exiftool (он у .docx не умеет писать вообще).
const OOXML_EXTENSIONS = new Set(['.docx', '.xlsx', '.pptx']);
const OOXML_METADATA_ENTRIES = ['docProps/core.xml', 'docProps/app.xml', 'docProps/custom.xml'];

// Только execFile с массивом аргументов — НИКОГДА exec() со строкой
// (конкатенация имени файла в shell-строку — известный класс уязвимостей
// command injection в инструментах такого рода). "--" перед путём у
// exiftool — дополнительная защита: имя файла, начинающееся на "-"
// (например "-rf.jpg"), не будет принято за флаг.
function runExec(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: EXEC_TIMEOUT_MS }, (error, _stdout, stderr) => {
      if (error) {
        reject(new Error(`${cmd} ${args[0] || ''} failed: ${error.message} ${String(stderr || '').slice(0, 300)}`.trim()));
      } else {
        resolve();
      }
    });
  });
}

async function stripImageMetadata(filePath: string): Promise<void> {
  await runExec('exiftool', ['-all=', '-overwrite_original', '--', filePath]);
}

async function stripAvMetadata(filePath: string): Promise<void> {
  // ffmpeg выбирает muxer по расширению выходного файла — ".mp3.stripped.tmp"
  // не распознаётся ни по одному контейнеру и падает на "Unable to choose an
  // output format". Расширение должно остаться последним в имени.
  const ext = path.extname(filePath);
  const tmpPath = `${filePath.slice(0, -ext.length)}.stripped.tmp${ext}`;
  try {
    await runExec('ffmpeg', [
      '-y',
      '-i', filePath,
      '-map_metadata', '-1',
      '-map_metadata:s:v', '-1',
      '-map_metadata:s:a', '-1',
      '-map_chapters', '-1',
      '-c', 'copy',
      tmpPath,
    ]);
    await fs.promises.rename(tmpPath, filePath);
  } catch (error) {
    await fs.promises.rm(tmpPath, { force: true });
    throw error;
  }
}

// exiftool на PDF делает инкрементальное обновление — старые метаданные
// формально скрыты, но физически остаются в файле и восстановимы. qpdf
// --linearize полностью переписывает структуру файла с нуля, поэтому его
// запускаем ВТОРЫМ шагом — именно он делает удаление необратимым.
async function stripPdfMetadata(filePath: string): Promise<void> {
  await runExec('exiftool', ['-all:all=', '-overwrite_original', '--', filePath]);
  const tmpPath = `${filePath}.linearized.tmp`;
  try {
    await runExec('qpdf', ['--linearize', '--', filePath, tmpPath]);
    await fs.promises.rename(tmpPath, filePath);
  } catch (error) {
    await fs.promises.rm(tmpPath, { force: true });
    throw error;
  }
}

async function stripOoxmlMetadata(filePath: string): Promise<void> {
  const zip = new AdmZip(filePath);
  let changed = false;
  for (const entryName of OOXML_METADATA_ENTRIES) {
    if (zip.getEntry(entryName)) {
      zip.deleteFile(entryName);
      changed = true;
    }
  }
  if (!changed) return;
  const tmpPath = `${filePath}.stripped.tmp`;
  try {
    await new Promise<void>((resolve, reject) => {
      zip.writeZip(tmpPath, (error) => (error ? reject(error) : resolve()));
    });
    await fs.promises.rename(tmpPath, filePath);
  } catch (error) {
    await fs.promises.rm(tmpPath, { force: true });
    throw error;
  }
}

/**
 * Очищает метаданные файла. Вызывается ПОСЛЕ rename() финальных частей и
 * ДО createBag() в /api/storage/finalize — последний момент до того, как
 * контент станет частью неизменяемого bag'а.
 *
 * Fail-closed: если файл формата, который мы ЗАЯВЛЯЕМ что обрабатываем,
 * не удалось обработать — бросаем исключение, вызывающий код обязан
 * отклонить всю заливку, а не опубликовать файл с непроверенными
 * метаданными. Форматы вне охвата (архивы и всё прочее) пропускаются без
 * изменений, не являются ошибкой — отмечается в UI отдельным лейблом
 * (см. CreateTorrentPage.tsx), не являются скрытой недоработкой.
 */
export async function stripFileMetadata(filePath: string): Promise<void> {
  const ext = path.extname(filePath).toLowerCase();

  if (IMAGE_EXTENSIONS.has(ext)) return stripImageMetadata(filePath);
  if (AV_EXTENSIONS.has(ext)) return stripAvMetadata(filePath);
  if (PDF_EXTENSIONS.has(ext)) return stripPdfMetadata(filePath);
  if (OOXML_EXTENSIONS.has(ext)) return stripOoxmlMetadata(filePath);

  // Расширение вне охвата (архивы и т.д.) — не трогаем файл, это не ошибка.
}

export type SanitizationCategory = 'media' | 'document' | 'none';

// 'media' — фото/аудио/видео, метаданные стираются полностью (exiftool/
// ffmpeg). 'document' — PDF/OOXML, стираются только свойства-метаданные
// (автор/компания/GPS и т.п.), содержимое документа не проверяется и не
// трогается. 'none' — формат вне охвата, файл публикуется как есть.
// Используется и для записи реального результата санитизации в БД (см.
// POST /api/storage/finalize, storage_deals.sanitizedFiles), и фронтом
// (CreateTorrentPage.tsx, дублирует этот же список — см. комментарий там).
export function classifySanitization(fileNameOrPath: string): SanitizationCategory {
  const ext = path.extname(fileNameOrPath).toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext) || AV_EXTENSIONS.has(ext)) return 'media';
  if (PDF_EXTENSIONS.has(ext) || OOXML_EXTENSIONS.has(ext)) return 'document';
  return 'none';
}
