import type { CanvasRendererProps } from '../blockApi';
import type { TableProps } from '../../schema/types';
import { TableView } from './TableView';

export function TableCanvas({ block }: CanvasRendererProps) {
  return <TableView props={block.props as TableProps} live={false} />;
}
