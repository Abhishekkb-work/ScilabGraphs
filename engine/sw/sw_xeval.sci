function o = sw_xeval(o, context)
    // Applies parameter text through the block's own "set" code, as Xcos does.
    // Scilab only prints a note when a value is wrong and keeps the old one, so that note becomes an error here.
    if typeof(o) <> "Block" then return; end
    sw__p = funcprot(); funcprot(0);
    function b = messagebox(msg, varargin)
        error(strcat(msg(:)', " "));
    endfunction
    function disp(varargin)
        error(strcat(string(varargin(1))(:)', " "));
    endfunction
    funcprot(sw__p);
    execstr("sw__b = " + o.gui + ";");
    o = xcosBlockEval(sw__b, o, context);
endfunction
