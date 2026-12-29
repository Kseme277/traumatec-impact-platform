import { useId, useState } from "react";

interface SwitchProps {
  label?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
  color?: "blue" | "gray";
  "aria-label"?: string;
}

const Switch: React.FC<SwitchProps> = ({
  label,
  checked,
  defaultChecked = false,
  disabled = false,
  onChange,
  color = "blue",
  "aria-label": ariaLabel,
}) => {
  const id = useId();
  const isControlled = checked !== undefined;
  const [internalChecked, setInternalChecked] = useState(defaultChecked);
  const isChecked = isControlled ? checked : internalChecked;

  const handleToggle = () => {
    if (disabled) return;
    const newCheckedState = !isChecked;
    if (!isControlled) {
      setInternalChecked(newCheckedState);
    }
    onChange?.(newCheckedState);
  };

  return (
    <div className={`custom-control custom-switch ${color === "gray" ? "custom-switch-off-secondary" : ""}`.trim()}>
      <input
        id={id}
        type="checkbox"
        className="custom-control-input"
        role="switch"
        checked={isChecked}
        disabled={disabled}
        aria-label={ariaLabel ?? label}
        onChange={handleToggle}
      />
      <label className="custom-control-label" htmlFor={id}>
        {label}
      </label>
    </div>
  );
};

export default Switch;
