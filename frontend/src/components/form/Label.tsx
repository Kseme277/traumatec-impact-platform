import { FC, ReactNode } from "react";

interface LabelProps {
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}

const Label: FC<LabelProps> = ({ htmlFor, children, className }) => {
  return (
    <label htmlFor={htmlFor} className={`font-weight-bold ${className ?? ""}`.trim()}>
      {children}
    </label>
  );
};

export default Label;
