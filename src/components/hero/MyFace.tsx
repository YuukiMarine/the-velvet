import type { CSSProperties } from 'react';
import { useAppStore } from '@/store';
import './hero.css';
import { copyText } from '@/i18n/core';

/** 一个人的脸：头像；没设头像就是名字的第一个字 */
export const FaceOf = ({ src, name, className = '', style }: { src?: string; name?: string; className?: string; style?: CSSProperties }) => (
  <span className={`my-face ${className}`} style={style}>{src ? <img src={src} alt="" draggable={false} /> : <b>{Array.from(name || copyText('客'))[0]}</b>}</span>
);

/** 画面里代表「你」的那张脸。主角是用户自己，不另画一个人 */
export const MyFace = ({ className, style }: { className?: string; style?: CSSProperties }) => {
  const user = useAppStore((s) => s.user);
  return <FaceOf src={user?.avatarDataUrl} name={user?.name} className={className} style={style} />;
};
