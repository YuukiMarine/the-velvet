/**
 * 图形里 <clipPath>、<pattern>、<linearGradient> 的编号，每画一份给一个新的。
 * url(#编号) 认的是整份文档里的第一个：底栏那几页收起来以后还在文档里，两处写死同一个编号的话，
 * 眼前这一份会去用收起来那一份的裁剪形状，而藏着的形状等于把东西全裁没。
 * 内容一模一样的渐变和花纹重名没关系，裁剪和 <use> 一定要用它。
 */
import { useId } from 'react';

export const useSvgId = (prefix: string): string => `${prefix}-${useId().replace(/[^\w-]/g, '')}`;
