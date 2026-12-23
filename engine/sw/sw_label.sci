function s = sw_label(h)
    s = "";
    if h.visible == "on" & h.text <> [] then
        s = strcat(h.text, " ");
    end
endfunction
